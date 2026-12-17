/* ============================================================
   app.js — оболочка Nova: метрики, фильтры, быстрые переходы,
   палитра стадий. Работает поверх существующей логики портала.
   ============================================================ */

(function () {
  'use strict';

  function money(value) {
    if (typeof formatMoney === 'function') return formatMoney(value);
    return Number(value || 0).toLocaleString('ru-RU') + ' ₽';
  }

  function itemsById() {
    var map = {};
    if (typeof items !== 'undefined' && Array.isArray(items)) {
      items.forEach(function (item) {
        map[String(item.id)] = item;
      });
    }
    return map;
  }

  function visibleIds() {
    var container = document.getElementById('app-container');
    if (!container) return [];
    var slides = container.querySelectorAll('.carousel__item');
    if (slides.length) {
      return Array.prototype.map.call(slides, function (s) {
        return String(s.dataset.id);
      });
    }
    var rows = container.querySelectorAll('tr[data-id]');
    return Array.prototype.map.call(rows, function (r) {
      return String(r.dataset.id);
    });
  }

  function updateMetrics() {
    var el = document.getElementById('nova-metrics');
    if (!el) return;
    var ids = visibleIds();
    var map = itemsById();
    var total = 0;
    var overdue = 0;
    ids.forEach(function (id) {
      var item = map[id];
      if (!item) return;
      if (typeof calculateTotalAmount === 'function')
        total += Number(calculateTotalAmount(item)) || 0;
      if (window.NovaData && window.NovaData.isPurchaseOverdue(item)) overdue += 1;
    });
    var parts = [];
    var stageCode = '';
    var active = document.querySelector('#app-container .carousel__item.is-active');
    if (active) {
      var activeItem = map[String(active.dataset.id)];
      if (activeItem && window.NovaData) stageCode = window.NovaData.getNovaStageCode(activeItem);
    }
    if (stageCode) parts.push('<span class="metric metric--stage">РАЗДЕЛ ' + stageCode + '</span>');
    parts.push('<span class="metric">' + String(ids.length).padStart(2, '0') + ' зап.</span>');
    parts.push('<span class="metric">' + money(total) + '</span>');
    if (overdue) {
      parts.push(
        '<span class="metric metric--overdue">' +
          String(overdue).padStart(2, '0') +
          ' проср.</span>',
      );
    }
    el.innerHTML = parts.join('');
  }

  // ── Фильтр стадий ─────────────────────────────────────

  function renderStageFilter() {
    var host = document.getElementById('nova-stage-filter');
    if (!host || !window.NovaData) return;
    var swatches = window.NovaData.stageFilterSwatches();
    var html =
      '<span class="stage-filter__label">Стадия:</span>' +
      '<button class="chip' +
      (novaStageFilter ? '' : ' is-active') +
      '" type="button" data-stage="">Все</button>';
    swatches.forEach(function (s) {
      html +=
        '<button class="stage-swatch' +
        (novaStageFilter === s.code ? ' is-active' : '') +
        '" type="button" data-stage="' +
        s.code +
        '" style="--dot-color:' +
        s.color +
        '" title="' +
        escapeHtml(s.label) +
        '" aria-label="' +
        escapeHtml(s.label) +
        '"></button>';
    });
    host.innerHTML = html;
    host.querySelectorAll('[data-stage]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        window.filterByStage(btn.getAttribute('data-stage') || '');
      });
    });
    renderFilterChip();
  }

  function renderFilterChip() {
    var chip = document.getElementById('nova-filter-chip');
    if (!chip || !window.NovaData) return;
    var label = window.NovaData.activeStageLabel();
    chip.hidden = !label;
    if (!label) return;
    chip.querySelector('[data-chip-label]').textContent = 'Фильтр: ' + label;
  }

  function clearStageFilter() {
    if (typeof window.filterByStage === 'function') window.filterByStage('');
  }

  function resetPurchaseFilters() {
    var input = document.getElementById('search-input');
    if (input) input.value = '';
    try {
      searchQuery = '';
    } catch (e) {
      /* noop */
    }
    novaStageFilter = '';
    var sort = document.getElementById('sort-select');
    if (sort) sort.value = 'default';
    try {
      currentSort = 'default';
    } catch (e) {
      /* noop */
    }
    if (typeof render === 'function') render();
  }

  // ── Быстрый переход и индикатор 2D ────────────────────

  function renderCarouselChrome() {
    var host = document.getElementById('app-container');
    if (!host || !host.classList.contains('purchase-carousel')) return;
    var carousel = host.querySelector('.carousel');
    if (!carousel) return;
    var slides = host.querySelectorAll('.carousel__item');
    if (!slides.length) return;
    var activeIndex = Math.max(
      0,
      Array.prototype.findIndex.call(slides, function (s) {
        return s.classList.contains('is-active');
      }),
    );
    var activeItem = itemsById()[String(slides[activeIndex].dataset.id)];
    var meta = activeItem && window.NovaData ? window.NovaData.getNovaStageMeta(activeItem) : null;

    var indicator = host.querySelector('.carousel__indicator');
    if (!indicator) {
      indicator = document.createElement('div');
      indicator.className = 'carousel__indicator';
      host.insertBefore(indicator, carousel);
    }
    indicator.innerHTML =
      '<span><strong>' +
      String(activeIndex + 1).padStart(2, '0') +
      ' / ' +
      String(slides.length).padStart(2, '0') +
      '</strong>' +
      (meta ? ' · ' + escapeHtml(meta.code + ' ' + meta.label) : '') +
      '</span><span>← → листать</span>';

    var quick = host.querySelector('.carousel__quick');
    if (!quick) {
      quick = document.createElement('div');
      quick.className = 'carousel__quick';
      host.appendChild(quick);
    }
    quick.innerHTML = '';
    var total = slides.length;
    if (total > 1) {
      var prevPage = document.createElement('button');
      prevPage.type = 'button';
      prevPage.className = 'carousel__quick-nav';
      prevPage.setAttribute('aria-label', 'Предыдущая закупка');
      prevPage.textContent = '◀';
      prevPage.addEventListener('click', function () {
        var arrow = carousel.querySelector('.carousel-arrow--prev');
        if (arrow) arrow.click();
      });
      quick.appendChild(prevPage);
    }
    var winSize = Math.min(7, total);
    var start = Math.max(0, Math.min(activeIndex - 3, total - winSize));
    var end = start + winSize;
    if (start > 0) {
      var leftGap = document.createElement('span');
      leftGap.className = 'carousel__quick-gap';
      leftGap.textContent = '…';
      quick.appendChild(leftGap);
    }
    var makeChip = function (i) {
      var slide = slides[i];
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'carousel__quick-chip' + (i === activeIndex ? ' is-active' : '');
      var chipItem = itemsById()[String(slide.dataset.id)];
      var chipMeta =
        chipItem && window.NovaData ? window.NovaData.getNovaStageMeta(chipItem) : null;
      b.innerHTML =
        (chipMeta
          ? '<span class="carousel__quick-dot" style="background:' + chipMeta.color + '"></span>'
          : '') +
        '№' +
        slide.dataset.id;
      b.addEventListener('click', function () {
        var dots = host.querySelectorAll('.carousel-dot');
        if (dots[i]) dots[i].click();
      });
      quick.appendChild(b);
    };
    for (var ci = start; ci < end; ci += 1) makeChip(ci);
    if (end < total) {
      var rightGap = document.createElement('span');
      rightGap.className = 'carousel__quick-gap';
      rightGap.textContent = '…';
      quick.appendChild(rightGap);
    }
    if (total > 1) {
      var nextPage = document.createElement('button');
      nextPage.type = 'button';
      nextPage.className = 'carousel__quick-nav';
      nextPage.setAttribute('aria-label', 'Следующая закупка');
      nextPage.textContent = '▶';
      nextPage.addEventListener('click', function () {
        var arrow = carousel.querySelector('.carousel-arrow--next');
        if (arrow) arrow.click();
      });
      quick.appendChild(nextPage);
    }

    var mobileNav = host.querySelector('.carousel__mobile-nav');
    if (!mobileNav) {
      mobileNav = document.createElement('div');
      mobileNav.className = 'carousel__mobile-nav';
      mobileNav.innerHTML =
        '<button type="button" class="btn" data-mobile-step="-1">' +
        window.NovaIcons.icon('chevron-left', 13) +
        '<span>Предыдущая</span></button>' +
        '<button type="button" class="btn" data-mobile-step="1">' +
        '<span>Следующая</span>' +
        window.NovaIcons.icon('chevron-right', 13) +
        '</button>';
      host.appendChild(mobileNav);
      mobileNav.querySelectorAll('[data-mobile-step]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var dir = Number(btn.getAttribute('data-mobile-step'));
          var selector = dir < 0 ? '.carousel-arrow--prev' : '.carousel-arrow--next';
          var arrow = carousel.querySelector(selector);
          if (arrow) arrow.click();
        });
      });
    }
    var mobilePrev = mobileNav.querySelector('[data-mobile-step="-1"]');
    var mobileNext = mobileNav.querySelector('[data-mobile-step="1"]');
    if (mobilePrev) mobilePrev.disabled = slides.length < 2;
    if (mobileNext) mobileNext.disabled = slides.length < 2;

    if (!carousel.dataset.chromeBound) {
      carousel.dataset.chromeBound = 'true';
      var refreshOnScroll = function () {
        clearTimeout(carousel._chromeTimer);
        carousel._chromeTimer = setTimeout(renderCarouselChrome, 180);
      };
      carousel.addEventListener('click', function (event) {
        // setActive() уже переключил слайд в обработчике самой кнопки,
        // поэтому пагинацию можно обновить синхронно, не дожидаясь scroll.
        if (event.target.closest('.carousel-dot, .carousel-arrow, .carousel__clone')) {
          renderCarouselChrome();
        }
      });
      var viewport = carousel.querySelector('.carousel__viewport');
      if (viewport) viewport.addEventListener('scroll', refreshOnScroll, { passive: true });
    }
  }

  function fitCardActionRows() {
    var container = document.getElementById('app-container');
    if (!container) return;
    // Панель действий 2D-карточки переносится через flex-wrap без обрезки и скроллбара.
    container.querySelectorAll('.purchase-card__actions.is-compact-icons').forEach(function (row) {
      row.classList.remove('is-compact-icons');
    });
  }

  function afterRender() {
    updateMetrics();
    renderStageFilter();
    renderCarouselChrome();
    ensureButtonLabels(document);
    fitCardActionRows();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fitCardActionRows);
  }

  function wrapRender() {
    if (typeof window.render !== 'function' || window.render.__novaWrapped) return;
    var original = window.render;
    var wrapped = function () {
      var result = original.apply(this, arguments);
      afterRender();
      return result;
    };
    wrapped.__novaWrapped = true;
    window.render = wrapped;
  }

  // ── Легенда стадий ───────────────────────────────────

  function toggleStageLegend() {
    var panel = document.getElementById('nova-legend');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'nova-legend';
      panel.className = 'stage-legend';
      document.body.appendChild(panel);
    }
    if (!panel.innerHTML.trim() && window.NovaData) {
      panel.innerHTML =
        '<div class="stage-legend__head"><span>Стадии воронки</span><button type="button" class="stage-legend__close" aria-label="Закрыть">×</button></div>' +
        window.NovaData.stageList()
          .map(function (s) {
            var m = window.NovaData.metaForStage(s.id);
            return (
              '<div class="stage-legend__row"><span class="stage-legend__swatch" style="background:' +
              m.color +
              '"></span><span class="stage-legend__code">' +
              m.code +
              '</span><span class="stage-legend__label">' +
              escapeHtml(m.label) +
              '</span></div>'
            );
          })
          .join('');
      panel.querySelector('.stage-legend__close').addEventListener('click', function () {
        panel.classList.remove('is-open');
      });
    }
    panel.classList.toggle('is-open');
  }

  // ── Палитра стадий в настройках ──────────────────────

  function renderStageColorEditor() {
    var host = document.getElementById('stages-mapping-container');
    if (!host || !window.NovaData) return;
    var editor = host.querySelector('.stage-color-editor');
    if (editor) return;
    var stages = window.NovaData.stageList();
    if (!stages.length) return;
    editor = document.createElement('div');
    editor.className = 'stage-color-editor';
    var head = document.createElement('p');
    head.className = 'field-hint';
    head.textContent =
      'Палитра отображения: цвет применяется к стадии во всех видах. Сохраняется в настройках приложения.';
    editor.appendChild(head);
    var map = (settings && settings.stageColors) || {};
    stages.forEach(function (s) {
      var meta = window.NovaData.metaForStage(s.id);
      var row = document.createElement('label');
      row.className = 'stage-color-row';
      var name = document.createElement('span');
      name.className = 'stage-color-row__name';
      name.textContent = meta.code + ' · ' + meta.label;
      var input = document.createElement('input');
      input.type = 'color';
      input.className = 'stage-color-row__input';
      input.value = map[String(s.id)] || meta.color;
      input.dataset.stageId = s.id;
      row.append(name, input);
      editor.appendChild(row);
    });
    var save = document.createElement('button');
    save.type = 'button';
    save.className = 'btn btn-sm btn-primary';
    save.textContent = 'Применить палитру';
    save.addEventListener('click', function () {
      var colors = {};
      editor.querySelectorAll('input[data-stage-id]').forEach(function (input) {
        colors[String(input.dataset.stageId)] = input.value;
      });
      settings.stageColors = colors;
      if (typeof saveSettingsToBoth === 'function') {
        saveSettingsToBoth();
        showToast('Палитра стадий сохранена', 'success');
      } else {
        showToast('Не удалось сохранить палитру', 'error');
      }
      if (typeof render === 'function') render();
    });
    editor.appendChild(save);
    host.appendChild(editor);
  }

  function bindStageTab() {
    var tab = document.querySelector('.admin-tab[data-tab="stages"]');
    if (!tab || tab.dataset.novaColorBound) return;
    tab.addEventListener('click', function () {
      setTimeout(renderStageColorEditor, 0);
    });
    tab.dataset.novaColorBound = 'true';
  }

  function decorateAdminTabs() {
    var map = {
      main: 'settings',
      roles: 'user',
      crm: 'file-text',
      deps: 'list',
      absence: 'clock',
      bot: 'send',
      stages: 'grid',
      logs: 'list',
    };
    document.querySelectorAll('.admin-tab').forEach(function (tab) {
      if (tab.querySelector('svg')) return;
      var name = map[tab.dataset.tab] || 'settings';
      tab.insertAdjacentHTML('afterbegin', window.NovaIcons.icon(name, 14));
    });
    var hint = document.getElementById('settings-entity-hint');
    if (hint && typeof ENTITY_TYPE_ID !== 'undefined') {
      hint.textContent = 'Панель администратора · Bitrix24 смарт-процесс ' + ENTITY_TYPE_ID;
    }
  }

  function applyBrandLogo() {
    if (!window.NovaLogo) return;
    var marks = document.querySelectorAll('.brand-mark');
    marks.forEach(function (mark) {
      mark.textContent = '';
      mark.classList.add('brand-mark--logo');
      mark.style.backgroundImage = 'url(' + window.NovaLogo + ')';
      mark.setAttribute('role', 'img');
      mark.setAttribute('aria-label', 'АЛЬТЕРНАТИВА');
    });
  }

  // ── ИИ-блок в мастере создания ───────────────────────

  function updateCreateAiHint() {
    var input = document.getElementById('create-ai-link');
    var hint = document.getElementById('create-ai-hint');
    if (!input || !hint) return;
    hint.textContent = input.value.trim()
      ? 'Указана ссылка на товар'
      : 'Загрузите фото спецификации или укажите ссылку';
  }

  function openCreateAiParse(mode) {
    var container = document.getElementById('purchase-items-container');
    if (!container) return;
    var card = container.querySelector('.pos-card');
    if (!card && typeof addDetailRow === 'function') {
      addDetailRow();
      card = container.querySelector('.pos-card');
    }
    if (!card) {
      if (typeof showToast === 'function') showToast('Сначала добавьте позицию', 'info');
      return;
    }
    if (mode === 'link') {
      var link = document.getElementById('create-ai-link');
      var target = card.querySelector('.det-link');
      if (link && target && link.value.trim()) {
        target.value = link.value.trim();
        if (typeof window.updateLinkBtnState === 'function') window.updateLinkBtnState(card);
      }
    }
    if (typeof window.openAiParseModal !== 'function') return;
    window.openAiParseModal(card);
    if (mode === 'photo') {
      var file = document.getElementById('ai-file-input');
      if (file) file.click();
    } else {
      var url = document.getElementById('ai-url-input');
      if (url) {
        url.focus();
        if (url.select) url.select();
      }
    }
  }

  function updatePositionNav() {
    if (typeof window.syncPositionScopeView === 'function') {
      window.syncPositionScopeView('create');
      return;
    }
    var container = document.getElementById('purchase-items-container');
    var nav = document.getElementById('position-nav');
    var label = document.getElementById('position-nav-label');
    if (!container || !nav) return;
    var cards = container.querySelectorAll('.pos-card');
    nav.hidden = cards.length < 2;
    var idx = Number(container.dataset.currentPos || 0);
    if (idx >= cards.length) idx = cards.length - 1;
    if (idx < 0) idx = 0;
    container.dataset.currentPos = String(idx);
    for (var i = 0; i < cards.length; i += 1) {
      cards[i].classList.toggle('is-current', i === idx);
    }
    if (label) label.textContent = cards.length ? idx + 1 + ' / ' + cards.length : '0 / 0';
  }

  function stepPosition(direction) {
    if (typeof window.stepPositionScope === 'function') {
      window.stepPositionScope('create', direction);
      return;
    }
    var container = document.getElementById('purchase-items-container');
    if (!container) return;
    var cards = Array.prototype.slice.call(container.querySelectorAll('.pos-card'));
    if (!cards.length) return;
    var idx = Number(container.dataset.currentPos || 0) + direction;
    if (idx < 0) idx = cards.length - 1;
    if (idx >= cards.length) idx = 0;
    container.dataset.currentPos = String(idx);
    var card = cards[idx];
    if (card.tagName === 'DETAILS') card.open = true;
    updatePositionNav();
  }

  function bindPositionNav() {
    document.querySelectorAll('[data-pos-step]').forEach(function (btn) {
      if (btn.dataset.posBound) return;
      btn.dataset.posBound = 'true';
      btn.addEventListener('click', function () {
        stepPosition(Number(btn.dataset.posStep));
      });
    });
    var container = document.getElementById('purchase-items-container');
    if (container && !container.dataset.posScrollBound) {
      container.dataset.posScrollBound = 'true';
      container.addEventListener(
        'wheel',
        function (event) {
          if (Math.abs(event.deltaY) < 1) return;
          var scrollable = container.scrollHeight > container.clientHeight + 1;
          if (scrollable) {
            var atTop = container.scrollTop <= 0;
            var atBottom =
              container.scrollTop + container.clientHeight >= container.scrollHeight - 1;
            var goingDown = event.deltaY > 0;
            if (!(goingDown ? atBottom : atTop)) return;
          }
          event.preventDefault();
          var now = Date.now();
          if (now - Number(container.dataset.wheelAt || 0) < 320) return;
          container.dataset.wheelAt = String(now);
          stepPosition(event.deltaY > 0 ? 1 : -1);
        },
        { passive: false },
      );
    }
    updatePositionNav();
  }

  function observePositions() {
    var container = document.getElementById('purchase-items-container');
    if (!container || typeof MutationObserver === 'undefined') return;
    var update = function () {
      var counter = document.getElementById('create-pos-count');
      if (counter) counter.textContent = String(container.querySelectorAll('.pos-card').length);
      updatePositionNav();
    };
    new MutationObserver(update).observe(container, { childList: true });
    update();
  }

  function handleCreateAiPaste(event) {
    var clipboard = event.clipboardData;
    if (!clipboard) return;
    var file = null;
    if (clipboard.items) {
      for (var i = 0; i < clipboard.items.length; i += 1) {
        if (clipboard.items[i].type.indexOf('image/') === 0) {
          file = clipboard.items[i].getAsFile();
          break;
        }
      }
    }
    var text = String(clipboard.getData('text') || '').trim();
    if (file) {
      event.preventDefault();
      openCreateAiParse('photo');
      var input = document.getElementById('ai-file-input');
      if (input && window.DataTransfer) {
        var dt = new DataTransfer();
        dt.items.add(file);
        input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }
    if (text && /^(https?:\/\/|www\.)\S+$/i.test(text)) {
      event.preventDefault();
      var link = document.getElementById('create-ai-link');
      if (link) {
        link.value = text;
        updateCreateAiHint();
      }
    }
  }

  function bindCreateAiPaste() {
    var zone = document.getElementById('create-ai-paste');
    if (zone && !zone.dataset.pasteBound) {
      zone.dataset.pasteBound = 'true';
      zone.addEventListener('paste', handleCreateAiPaste);
    }
    if (!document.body.dataset.createPasteBound) {
      document.body.dataset.createPasteBound = 'true';
      document.addEventListener('paste', function (event) {
        var modal = document.getElementById('modal-create');
        if (!modal || modal.style.display !== 'flex') return;
        var tag = String((event.target && event.target.tagName) || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        handleCreateAiPaste(event);
      });
    }
  }

  // ── Поиск и клавиатура ───────────────────────────────

  function bindSearch() {
    var input = document.getElementById('search-input');
    if (!input) return;
    document.addEventListener('keydown', function (event) {
      var tag = String((event.target && event.target.tagName) || '').toLowerCase();
      var typing = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (event.key === '/' && !typing) {
        event.preventDefault();
        input.focus();
        input.select();
      } else if (event.key === 'Escape' && document.activeElement === input) {
        input.value = '';
        if (typeof onSearchChange === 'function') onSearchChange('');
      }
    });
  }

  // ── Доступные имена иконок-кнопок ────────────────────

  function ensureButtonLabels(root) {
    var scope = root && root.querySelectorAll ? root : document;
    if (scope.matches && scope.matches('button:not([aria-label])')) {
      var own = scope.getAttribute('title') || (scope.textContent || '').trim();
      if (own) scope.setAttribute('aria-label', own);
    }
    scope.querySelectorAll('button:not([aria-label])').forEach(function (b) {
      var label = b.getAttribute('title') || (b.textContent || '').trim();
      if (label) b.setAttribute('aria-label', label);
    });
  }

  function observeButtonLabels() {
    if (typeof MutationObserver === 'undefined') return;
    var observer = new MutationObserver(function (mutations) {
      mutations.forEach(function (m) {
        m.addedNodes.forEach(function (node) {
          if (node.nodeType === 1) ensureButtonLabels(node);
        });
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  // ── На��тройки / меню ────────────────────────────────

  function openAdminOrMenu(event) {
    if (
      typeof currentRole !== 'undefined' &&
      currentRole === 'admin' &&
      typeof window.openAdminPanel === 'function'
    ) {
      window.openAdminPanel();
    } else if (typeof window.toggleUserMenu === 'function') {
      window.toggleUserMenu(event);
    }
  }

  // ── Инициализация ───────────────────────────────────

  function bindRowMenus() {
    if (document.body.dataset.rowMenuBound) return;
    document.body.dataset.rowMenuBound = 'true';
    var closeMenus = function () {
      document.querySelectorAll('.row-menu.is-open').forEach(function (menu) {
        menu.classList.remove('is-open');
        var card = menu.closest('.purchase-card');
        if (card) card.classList.remove('is-menu-open');
        var list = menu.querySelector('.row-menu__list');
        if (list) list.hidden = true;
        var t = menu.querySelector('.row-menu__trigger');
        if (t) t.setAttribute('aria-expanded', 'false');
      });
    };
    document.addEventListener(
      'click',
      function (event) {
        var trigger = event.target.closest('.row-menu__trigger');
        var insideListAction = event.target.closest('.row-menu__list button, .row-menu__list a');
        if (insideListAction) {
          setTimeout(closeMenus, 0);
          return;
        }
        document.querySelectorAll('.row-menu.is-open').forEach(function (menu) {
          if (trigger && menu.contains(trigger)) return;
          menu.classList.remove('is-open');
          var card = menu.closest('.purchase-card');
          if (card) card.classList.remove('is-menu-open');
          var list = menu.querySelector('.row-menu__list');
          if (list) list.hidden = true;
          var t = menu.querySelector('.row-menu__trigger');
          if (t) t.setAttribute('aria-expanded', 'false');
        });
        if (!trigger) return;
        var menu = trigger.closest('.row-menu');
        var list = menu.querySelector('.row-menu__list');
        var card = menu.closest('.purchase-card');
        var open = list.hidden;
        if (open && !card) {
          var rect = trigger.getBoundingClientRect();
          // position:fixed привязан к вьюпорту без скроллбаров (ICB).
          // documentElement.clientWidth в этом проекте его не отражает,
          // поэтому размер вьюпорта берём из геометрии корня.
          var vpW = document.documentElement.getBoundingClientRect().width;
          var vpH = document.documentElement.clientHeight;
          // Измеряем меню и открываем вверх в доке (у нижней границы окна)
          // или в таблице, если снизу не хватает места.
          var inDock = !!trigger.closest('.action-dock');
          list.hidden = false;
          list.style.position = 'fixed';
          list.style.left = 'auto';
          // Ширину меряем при неограниченной ширине (right: 0), иначе
          // shrink-to-fit упирается в узкий .row-menu.
          list.style.right = '0px';
          var menuH = list.offsetHeight;
          var fitsAbove = rect.top - 4 >= menuH + 8;
          var fitsBelow = vpH - rect.bottom >= menuH + 8;
          var openUp = inDock ? fitsAbove || !fitsBelow : !fitsBelow && fitsAbove;
          list.style.top = openUp
            ? Math.round(rect.top - menuH - 4) + 'px'
            : Math.round(rect.bottom + 4) + 'px';
          list.style.bottom = 'auto';
          var rightPx = Math.round(vpW - rect.right);
          var maxRight = vpW - list.offsetWidth - 8;
          rightPx = Math.max(8, Math.min(rightPx, maxRight));
          list.style.right = rightPx + 'px';
        } else {
          list.style.position = '';
          list.style.top = '';
          list.style.bottom = '';
          list.style.right = '';
          list.style.left = '';
        }
        list.hidden = !open;
        menu.classList.toggle('is-open', open);
        if (card) card.classList.toggle('is-menu-open', open);
        trigger.setAttribute('aria-expanded', String(open));
      },
      true,
    );
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      if (document.body.classList.contains('modal-open')) return;
      var menu = document.querySelector('.row-menu.is-open');
      if (!menu) return;
      closeMenus();
      var t = menu.querySelector('.row-menu__trigger');
      if (t) t.focus();
    });
    window.addEventListener('scroll', closeMenus, true);
    var resizeTimer = 0;
    window.addEventListener('resize', function () {
      closeMenus();
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(fitCardActionRows, 100);
    });
  }

  function init() {
    wrapRender();
    bindSearch();
    bindStageTab();
    decorateAdminTabs();
    applyBrandLogo();
    observePositions();
    bindPositionNav();
    bindRowMenus();
    bindCreateAiPaste();
    observeButtonLabels();
    ensureButtonLabels(document);
    document.querySelectorAll('[data-tab]').forEach(function (btn) {
      if (btn.classList.contains('tab-btn') || btn.classList.contains('mobile-nav-btn')) return;
      if (btn.classList.contains('tab-chip') || btn.classList.contains('admin-tab')) return;
      if (btn.closest('.admin-tabs')) return;
      var tab = btn.getAttribute('data-tab');
      if (tab !== 'my_requests' && tab !== 'inbox' && tab !== 'all') return;
      btn.addEventListener('click', function () {
        if (typeof switchTab === 'function') switchTab(tab);
      });
    });
    afterRender();
  }

  window.NovaApp = {
    updateMetrics: updateMetrics,
    renderStageFilter: renderStageFilter,
    renderCarouselChrome: renderCarouselChrome,
    fitCardActionRows: fitCardActionRows,
    toggleStageLegend: toggleStageLegend,
    openAdminOrMenu: openAdminOrMenu,
    clearStageFilter: clearStageFilter,
    resetPurchaseFilters: resetPurchaseFilters,
  };

  window.toggleStageLegend = toggleStageLegend;
  window.openAdminOrMenu = openAdminOrMenu;
  window.resetPurchaseFilters = resetPurchaseFilters;
  window.clearStageFilter = clearStageFilter;
  window.openCreateAiParse = openCreateAiParse;
  window.updateCreateAiHint = updateCreateAiHint;

  if (document.readyState === 'complete') {
    init();
  } else {
    document.addEventListener('DOMContentLoaded', init);
  }
})();
