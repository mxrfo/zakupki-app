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
    if (
      typeof currentView !== 'undefined' &&
      currentView === 'table' &&
      Array.isArray(window._novaFilteredIds)
    ) {
      return window._novaFilteredIds;
    }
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
    try {
      hideClosedPurchases = true;
      localStorage.setItem('purchase_show_closed_1088', '0');
    } catch (e) {
      /* noop */
    }
    if (typeof window.syncHideClosedControl === 'function') window.syncHideClosedControl();
    var sort = document.getElementById('sort-select');
    if (sort) sort.value = 'default';
    try {
      currentSort = 'default';
      localStorage.setItem('purchase_sort_1088', 'default');
    } catch (e) {
      /* noop */
    }
    if (typeof window.syncSortControl === 'function') window.syncSortControl();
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
    var prevIdx =
      typeof carousel._prevQuickIndex === 'number' ? carousel._prevQuickIndex : activeIndex;
    var stepDir = activeIndex > prevIdx ? 1 : activeIndex < prevIdx ? -1 : 0;
    carousel._prevQuickIndex = activeIndex;
    var counterText =
      String(activeIndex + 1).padStart(2, '0') + ' / ' + String(slides.length).padStart(2, '0');

    var indicator = host.querySelector('.carousel__indicator');
    if (!indicator) {
      indicator = document.createElement('div');
      indicator.className = 'carousel__indicator';
      host.insertBefore(indicator, carousel);
    }
    indicator.innerHTML =
      '<span class="carousel__indicator-left">' +
      '<button type="button" class="carousel__indicator-counter' +
      (stepDir > 0 ? ' is-tick-next' : stepDir < 0 ? ' is-tick-prev' : '') +
      '" aria-label="Календарь всех закупок" title="Открыть календарь всех закупок" aria-expanded="' +
      (isCalendarPopoverOpen() ? 'true' : 'false') +
      '"><strong>' +
      counterText +
      '</strong></button>' +
      (meta
        ? '<span class="carousel__indicator-stage"> · ' +
          escapeHtml(meta.code + ' ' + meta.label) +
          '</span>'
        : '') +
      '</span><span>← → листать</span>';
    var counterBtn = indicator.querySelector('.carousel__indicator-counter');
    if (counterBtn) {
      counterBtn.addEventListener('click', function () {
        toggleCalendarPopover(counterBtn);
      });
    }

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
    var quickViewport = document.createElement('div');
    quickViewport.className = 'carousel__quick-viewport';
    var track = document.createElement('div');
    track.className =
      'carousel__quick-track' +
      (stepDir > 0 ? ' is-step-next' : stepDir < 0 ? ' is-step-prev' : '');
    // При 7 чипах и двух бейджах пропуска строка шире карточки (620px) и прячет ▶;
    // окно в 5 чипов при total > 6 помещается целиком, а скролл идёт только внутри трека.
    var winSize = total <= 6 ? total : 5;
    var start = Math.max(0, Math.min(activeIndex - Math.floor(winSize / 2), total - winSize));
    var end = start + winSize;
    if (start > 0) {
      var leftGap = document.createElement('button');
      leftGap.type = 'button';
      leftGap.className = 'carousel__quick-gap';
      leftGap.title = 'На ' + winSize + ' назад (ещё ' + start + ')';
      leftGap.setAttribute('aria-label', 'Перейти назад по списку');
      leftGap.textContent = '‹ +' + start;
      leftGap.addEventListener('click', function () {
        var dots = host.querySelectorAll('.carousel-dot');
        var target = Math.max(0, activeIndex - winSize);
        if (dots[target]) dots[target].click();
      });
      track.appendChild(leftGap);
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
      track.appendChild(b);
    };
    for (var ci = start; ci < end; ci += 1) makeChip(ci);
    if (end < total) {
      var remainingRight = total - end;
      var rightGap = document.createElement('button');
      rightGap.type = 'button';
      rightGap.className = 'carousel__quick-gap';
      rightGap.title = 'На ' + winSize + ' вперёд (ещё ' + remainingRight + ')';
      rightGap.setAttribute('aria-label', 'Перейти вперёд по списку');
      rightGap.textContent = '+' + remainingRight + ' ›';
      rightGap.addEventListener('click', function () {
        var dots = host.querySelectorAll('.carousel-dot');
        var target = Math.min(total - 1, activeIndex + winSize);
        if (dots[target]) dots[target].click();
      });
      track.appendChild(rightGap);
    }
    quickViewport.appendChild(track);
    quick.appendChild(quickViewport);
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
    var activeQuickChip = track.querySelector('.carousel__quick-chip.is-active');
    if (activeQuickChip && quickViewport.scrollWidth > quickViewport.clientWidth) {
      quickViewport.scrollLeft = Math.max(
        0,
        activeQuickChip.offsetLeft +
          activeQuickChip.offsetWidth / 2 -
          quickViewport.clientWidth / 2,
      );
    }

    var progress = host.querySelector('.carousel__progress');
    if (total > 1) {
      if (!progress) {
        progress = document.createElement('div');
        progress.className = 'carousel__progress';
        progress.setAttribute('aria-hidden', 'true');
        progress.innerHTML = '<span class="carousel__progress-bar"></span>';
        host.appendChild(progress);
      }
      var bar = progress.querySelector('.carousel__progress-bar');
      if (bar) {
        bar.style.width = (((activeIndex + 1) / total) * 100).toFixed(2) + '%';
      }
    } else if (progress && progress.parentNode) {
      progress.parentNode.removeChild(progress);
    }

    var mobileNav = host.querySelector('.carousel__mobile-nav');
    if (!mobileNav) {
      mobileNav = document.createElement('div');
      mobileNav.className = 'carousel__mobile-nav';
      mobileNav.innerHTML =
        '<button type="button" class="btn" data-mobile-step="-1">' +
        window.NovaIcons.icon('chevron-left', 13) +
        '<span>Предыдущая</span></button>' +
        '<button type="button" class="btn carousel__mobile-cal" data-mobile-cal="1" aria-label="Календарь всех закупок" title="Открыть календарь всех закупок">' +
        '<span>' +
        counterText +
        '</span></button>' +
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
      var mobileCalBtn = mobileNav.querySelector('[data-mobile-cal]');
      if (mobileCalBtn) {
        mobileCalBtn.addEventListener('click', function () {
          toggleCalendarPopover(mobileCalBtn);
        });
      }
    }
    var mobilePrev = mobileNav.querySelector('[data-mobile-step="-1"]');
    var mobileNext = mobileNav.querySelector('[data-mobile-step="1"]');
    var mobileCal = mobileNav.querySelector('[data-mobile-cal]');
    if (mobilePrev) mobilePrev.disabled = slides.length < 2;
    if (mobileNext) mobileNext.disabled = slides.length < 2;
    if (mobileCal) {
      var mobileCalLabel = mobileCal.querySelector('span');
      if (mobileCalLabel) mobileCalLabel.textContent = counterText;
      mobileCal.disabled = slides.length < 1;
      mobileCal.setAttribute('aria-expanded', isCalendarPopoverOpen() ? 'true' : 'false');
    }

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

  // ── Календарь закупок для карточных видов (2D и 3D) ──────

  var CAL_MONTHS_RU = [
    'Январь',
    'Февраль',
    'Март',
    'Апрель',
    'Май',
    'Июнь',
    'Июль',
    'Август',
    'Сентябрь',
    'Октябрь',
    'Ноябрь',
    'Декабрь',
  ];
  var CAL_WEEKDAYS_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  var calState = {
    mode: 'deadline',
    monthKey: '',
    selectedDay: '',
    anchorEl: null,
    popEl: null,
  };

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function toDayKeyFromDate(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function parseCalendarDayKey(raw) {
    if (!raw) return '';
    var text = String(raw).trim();
    if (!text) return '';
    var iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return iso[1] + '-' + iso[2] + '-' + iso[3];
    var ru = text.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
    if (ru) return ru[3] + '-' + ru[2] + '-' + ru[1];
    var parsed = new Date(text);
    if (isNaN(parsed.getTime())) return '';
    return toDayKeyFromDate(parsed);
  }

  function formatCalDayRu(dayKey) {
    var m = String(dayKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return 'Без срока';
    var monthIdx = Number(m[2]) - 1;
    var monthsGen = [
      'января',
      'февраля',
      'марта',
      'апреля',
      'мая',
      'июня',
      'июля',
      'августа',
      'сентября',
      'октября',
      'ноября',
      'декабря',
    ];
    return Number(m[3]) + ' ' + (monthsGen[monthIdx] || m[2]) + ' ' + m[1];
  }

  function getCalItemRawDate(item, mode) {
    if (!item) return '';
    if (mode === 'created') {
      return item.createdTime || item.CREATED_TIME || item.begindate || item.BEGINDATE || '';
    }
    var deadlineKey = typeof actualFields !== 'undefined' ? actualFields.deadlineZakup : '';
    return deadlineKey ? item[deadlineKey] || '' : '';
  }

  function buildPurchaseCalendarData(list, mode) {
    var useMode = mode === 'created' ? 'created' : 'deadline';
    var byDay = {};
    var unscheduled = [];
    var monthSet = {};
    var entries = Array.isArray(list) ? list : [];

    entries.forEach(function (item, idx) {
      if (!item) return;
      var dayKey = parseCalendarDayKey(getCalItemRawDate(item, useMode));
      var meta =
        typeof window !== 'undefined' && window.NovaData
          ? window.NovaData.getNovaStageMeta(item)
          : null;
      var desc = '';
      if (typeof getShortDesc === 'function') {
        desc = getShortDesc(item);
      } else {
        var shortKey = typeof actualFields !== 'undefined' ? actualFields.shortDesc : '';
        desc = (shortKey && item[shortKey]) || item.title || 'Закупка #' + item.id;
      }
      var amount =
        typeof calculateTotalAmount === 'function' ? Number(calculateTotalAmount(item)) || 0 : 0;
      var entry = {
        id: String(item.id),
        slideIndex: idx,
        dayKey: dayKey,
        title: String(desc || 'Закупка #' + item.id),
        amount: amount,
        stageCode: meta ? meta.code : '',
        stageLabel: meta ? meta.label : '',
        stageColor: meta ? meta.color : '#64748b',
      };
      if (dayKey) {
        if (!byDay[dayKey]) byDay[dayKey] = [];
        byDay[dayKey].push(entry);
        monthSet[dayKey.slice(0, 7)] = true;
      } else {
        unscheduled.push(entry);
      }
    });

    return {
      mode: useMode,
      byDay: byDay,
      unscheduled: unscheduled,
      months: Object.keys(monthSet).sort(),
      totalCount: entries.length,
    };
  }

  function getCalendarCardItems() {
    var map = itemsById();
    return visibleIds()
      .map(function (id) {
        return map[id];
      })
      .filter(Boolean);
  }

  function resolveInitialCalSelection(data) {
    var todayKey = toDayKeyFromDate(new Date());
    var todayMonth = todayKey.slice(0, 7);
    var active = document.querySelector('#app-container .carousel__item.is-active');
    var activeId = active ? String(active.dataset.id) : '';
    if (activeId) {
      var activeMap = itemsById();
      var activeDay = parseCalendarDayKey(getCalItemRawDate(activeMap[activeId], data.mode));
      if (activeDay) {
        calState.monthKey = activeDay.slice(0, 7);
        calState.selectedDay = activeDay;
        return;
      }
    }
    var dayKeys = Object.keys(data.byDay).sort();
    if (data.byDay[todayKey]) {
      calState.monthKey = todayMonth;
      calState.selectedDay = todayKey;
      return;
    }
    var inTodayMonth = dayKeys.filter(function (k) {
      return k.slice(0, 7) === todayMonth;
    });
    if (inTodayMonth.length) {
      var upcoming = inTodayMonth.find(function (k) {
        return k >= todayKey;
      });
      calState.monthKey = todayMonth;
      calState.selectedDay = upcoming || inTodayMonth[0];
      return;
    }
    if (dayKeys.length) {
      var upcomingAny = dayKeys.find(function (k) {
        return k >= todayKey;
      });
      var chosen = upcomingAny || dayKeys[dayKeys.length - 1];
      calState.monthKey = chosen.slice(0, 7);
      calState.selectedDay = chosen;
      return;
    }
    calState.monthKey = todayMonth;
    calState.selectedDay = data.unscheduled.length ? 'none' : todayKey;
  }

  function shiftMonthKey(monthKey, delta) {
    var m = String(monthKey || '').match(/^(\d{4})-(\d{2})$/);
    var d = m ? new Date(Number(m[1]), Number(m[2]) - 1 + delta, 1) : new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
  }

  function isCalendarPopoverOpen() {
    var pop = calState.popEl || document.getElementById('nova-calendar-popover');
    if (!pop) return false;
    if (pop.classList.contains('is-open')) return true;
    try {
      return pop.matches(':popover-open');
    } catch (e) {
      return false;
    }
  }

  function syncCalendarTriggerAria() {
    var open = isCalendarPopoverOpen();
    document
      .querySelectorAll('.carousel__indicator-counter, .carousel__mobile-cal, .stage-pager__status')
      .forEach(function (btn) {
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
  }

  function closeCalendarPopover() {
    var pop = calState.popEl || document.getElementById('nova-calendar-popover');
    if (!pop) return;
    if (typeof pop.hidePopover === 'function' && 'popover' in HTMLElement.prototype) {
      try {
        if (pop.matches(':popover-open')) pop.hidePopover();
      } catch (e) {
        /* noop */
      }
    }
    pop.classList.remove('is-open');
    calState.anchorEl = null;
    syncCalendarTriggerAria();
  }

  function positionCalendarPopover(anchorEl) {
    var pop = calState.popEl;
    if (!pop) return;
    var vw = window.innerWidth || document.documentElement.clientWidth || 1024;
    var vh = window.innerHeight || document.documentElement.clientHeight || 768;

    if (vw <= 639 || !anchorEl || typeof anchorEl.getBoundingClientRect !== 'function') {
      pop.style.left = '';
      pop.style.top = '';
      pop.style.right = '';
      pop.style.bottom = '';
      pop.classList.add('is-mobile-sheet');
      return;
    }

    pop.classList.remove('is-mobile-sheet');
    var rect = anchorEl.getBoundingClientRect();
    var popWidth = Math.min(368, vw - 16);
    var popHeight = Math.min(pop.offsetHeight || 440, vh - 24);
    var left = rect.right - popWidth;
    if (left < 8) left = rect.left;
    if (left + popWidth > vw - 8) left = vw - popWidth - 8;
    if (left < 8) left = 8;

    var top = rect.bottom + 8;
    if (top + popHeight > vh - 8) {
      var aboveTop = rect.top - popHeight - 8;
      top = aboveTop >= 8 ? aboveTop : Math.max(8, vh - popHeight - 8);
    }
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
    pop.style.right = 'auto';
    pop.style.bottom = 'auto';
  }

  function jumpToPurchaseCard(purchaseId) {
    var container = document.getElementById('app-container');
    if (container) {
      var slides = container.querySelectorAll('.carousel__item');
      var targetIdx = -1;
      Array.prototype.forEach.call(slides, function (slide, idx) {
        if (String(slide.dataset.id) === String(purchaseId)) targetIdx = idx;
      });
      var dots = container.querySelectorAll('.carousel-dot');
      if (targetIdx >= 0 && dots[targetIdx]) {
        dots[targetIdx].click();
        closeCalendarPopover();
        return;
      }
    }
    closeCalendarPopover();
    if (typeof window.openViewModal === 'function') window.openViewModal(Number(purchaseId));
  }

  function renderCalendarPopover() {
    var pop = ensureCalendarPopover();
    var cardItems = getCalendarCardItems();
    var data = buildPurchaseCalendarData(cardItems, calState.mode);
    if (!calState.monthKey) resolveInitialCalSelection(data);

    var match = String(calState.monthKey || '').match(/^(\d{4})-(\d{2})$/);
    var now = new Date();
    var year = match ? Number(match[1]) : now.getFullYear();
    var month = match ? Number(match[2]) - 1 : now.getMonth();
    var monthKey = year + '-' + pad2(month + 1);
    calState.monthKey = monthKey;

    var todayKey = toDayKeyFromDate(now);
    var firstDay = new Date(year, month, 1);
    var startOffset = (firstDay.getDay() + 6) % 7;
    var daysInMonth = new Date(year, month + 1, 0).getDate();

    var gridCellsHtml = '';
    for (var lead = 0; lead < startOffset; lead += 1) {
      gridCellsHtml += '<span class="cal-popover__empty" aria-hidden="true"></span>';
    }
    for (var day = 1; day <= daysInMonth; day += 1) {
      var dayKey = monthKey + '-' + pad2(day);
      var dayItems = data.byDay[dayKey] || [];
      var isToday = dayKey === todayKey;
      var isSelected = calState.selectedDay === dayKey;
      var classes = ['cal-popover__day'];
      if (dayItems.length) classes.push('has-items');
      if (isToday) classes.push('is-today');
      if (isSelected) classes.push('is-selected');
      var dotsHtml = '';
      if (dayItems.length) {
        dotsHtml = '<span class="cal-popover__dots">';
        dayItems.slice(0, 3).forEach(function (entry) {
          dotsHtml +=
            '<span class="cal-popover__dot" style="background:' + entry.stageColor + '"></span>';
        });
        if (dayItems.length > 3) {
          dotsHtml += '<span class="cal-popover__more">+' + (dayItems.length - 3) + '</span>';
        }
        dotsHtml += '</span>';
      }
      gridCellsHtml +=
        '<button type="button" class="' +
        classes.join(' ') +
        '" data-cal-day="' +
        dayKey +
        '" aria-pressed="' +
        (isSelected ? 'true' : 'false') +
        '">' +
        '<span class="cal-popover__day-num">' +
        day +
        '</span>' +
        dotsHtml +
        '</button>';
    }

    var selectedList =
      calState.selectedDay === 'none' ? data.unscheduled : data.byDay[calState.selectedDay] || [];
    var agendaHeading =
      calState.selectedDay === 'none'
        ? 'Без срока · ' + selectedList.length
        : formatCalDayRu(calState.selectedDay) + ' · ' + selectedList.length;

    var agendaHtml = '';
    if (!data.totalCount) {
      agendaHtml = '<div class="cal-popover__none">По текущим фильтрам закупок нет</div>';
    } else if (!selectedList.length) {
      agendaHtml =
        '<div class="cal-popover__none">На выбранную дату записей нет. Нажмите на день с точками</div>';
    } else {
      agendaHtml = selectedList
        .map(function (entry) {
          return (
            '<button type="button" class="cal-popover__item" data-cal-jump-id="' +
            escapeHtml(entry.id) +
            '">' +
            '<span class="cal-popover__item-dot" style="background:' +
            entry.stageColor +
            '"></span>' +
            '<span class="cal-popover__item-main">' +
            '<span class="cal-popover__item-top"><strong>#' +
            escapeHtml(entry.id) +
            '</strong><span>' +
            escapeHtml(entry.stageCode || entry.stageLabel || '') +
            '</span></span>' +
            '<span class="cal-popover__item-title">' +
            escapeHtml(entry.title) +
            '</span>' +
            '</span>' +
            '<span class="cal-popover__item-sum">' +
            escapeHtml(money(entry.amount)) +
            '</span>' +
            '</button>'
          );
        })
        .join('');
    }

    var unscheduledChip =
      data.unscheduled.length > 0
        ? '<button type="button" class="cal-popover__unscheduled' +
          (calState.selectedDay === 'none' ? ' is-selected' : '') +
          '" data-cal-day="none">Без срока (' +
          data.unscheduled.length +
          ')</button>'
        : '';

    pop.innerHTML =
      '<div class="cal-popover__head">' +
      '<div class="cal-popover__title-wrap">' +
      '<strong class="cal-popover__title">Календарь закупок</strong>' +
      '<span class="cal-popover__count">' +
      data.totalCount +
      '</span>' +
      '</div>' +
      '<button type="button" class="cal-popover__close" data-cal-close="1" aria-label="Закрыть календарь">✕</button>' +
      '</div>' +
      '<div class="cal-popover__toolbar">' +
      '<div class="cal-popover__modes" role="group" aria-label="Группировка дат">' +
      '<button type="button" class="cal-popover__mode' +
      (calState.mode === 'deadline' ? ' is-active' : '') +
      '" data-cal-mode="deadline">По сроку</button>' +
      '<button type="button" class="cal-popover__mode' +
      (calState.mode === 'created' ? ' is-active' : '') +
      '" data-cal-mode="created">По дате</button>' +
      '</div>' +
      unscheduledChip +
      '</div>' +
      '<div class="cal-popover__month-nav">' +
      '<button type="button" class="cal-popover__nav-btn" data-cal-month-step="-1" aria-label="Предыдущий месяц">‹</button>' +
      '<button type="button" class="cal-popover__month-label" data-cal-today="1" title="Перейти к текущему месяцу">' +
      CAL_MONTHS_RU[month] +
      ' ' +
      year +
      '</button>' +
      '<button type="button" class="cal-popover__nav-btn" data-cal-month-step="1" aria-label="Следующий месяц">›</button>' +
      '</div>' +
      '<div class="cal-popover__weekdays">' +
      CAL_WEEKDAYS_RU.map(function (w) {
        return '<span>' + w + '</span>';
      }).join('') +
      '</div>' +
      '<div class="cal-popover__grid">' +
      gridCellsHtml +
      '</div>' +
      '<div class="cal-popover__agenda-head">' +
      escapeHtml(agendaHeading) +
      '</div>' +
      '<div class="cal-popover__agenda">' +
      agendaHtml +
      '</div>';
  }

  function ensureCalendarPopover() {
    var existing = document.getElementById('nova-calendar-popover');
    if (existing) {
      calState.popEl = existing;
      return existing;
    }
    var pop = document.createElement('div');
    pop.id = 'nova-calendar-popover';
    pop.className = 'cal-popover';
    pop.setAttribute('popover', 'auto');
    pop.setAttribute('aria-label', 'Календарь закупок');
    document.body.appendChild(pop);
    calState.popEl = pop;

    pop.addEventListener('toggle', function () {
      if (!isCalendarPopoverOpen()) {
        calState.anchorEl = null;
      }
      syncCalendarTriggerAria();
    });

    pop.addEventListener('click', function (event) {
      var closeBtn = event.target.closest('[data-cal-close]');
      if (closeBtn) {
        closeCalendarPopover();
        return;
      }
      var modeBtn = event.target.closest('[data-cal-mode]');
      if (modeBtn) {
        var nextMode = modeBtn.getAttribute('data-cal-mode');
        if (nextMode && nextMode !== calState.mode) {
          calState.mode = nextMode;
          calState.monthKey = '';
          calState.selectedDay = '';
          renderCalendarPopover();
          positionCalendarPopover(calState.anchorEl);
        }
        return;
      }
      var stepBtn = event.target.closest('[data-cal-month-step]');
      if (stepBtn) {
        var step = Number(stepBtn.getAttribute('data-cal-month-step')) || 0;
        calState.monthKey = shiftMonthKey(calState.monthKey, step);
        var data = buildPurchaseCalendarData(getCalendarCardItems(), calState.mode);
        var monthPrefix = calState.monthKey;
        var daysInTarget = Object.keys(data.byDay)
          .filter(function (k) {
            return k.slice(0, 7) === monthPrefix;
          })
          .sort();
        calState.selectedDay = daysInTarget[0] || monthPrefix + '-01';
        renderCalendarPopover();
        positionCalendarPopover(calState.anchorEl);
        return;
      }
      var todayBtn = event.target.closest('[data-cal-today]');
      if (todayBtn) {
        var today = toDayKeyFromDate(new Date());
        calState.monthKey = today.slice(0, 7);
        calState.selectedDay = today;
        renderCalendarPopover();
        positionCalendarPopover(calState.anchorEl);
        return;
      }
      var dayBtn = event.target.closest('[data-cal-day]');
      if (dayBtn) {
        calState.selectedDay = dayBtn.getAttribute('data-cal-day') || '';
        renderCalendarPopover();
        positionCalendarPopover(calState.anchorEl);
        return;
      }
      var jumpBtn = event.target.closest('[data-cal-jump-id]');
      if (jumpBtn) {
        jumpToPurchaseCard(jumpBtn.getAttribute('data-cal-jump-id'));
      }
    });

    if (!('popover' in HTMLElement.prototype)) {
      document.addEventListener('click', function (event) {
        if (!isCalendarPopoverOpen()) return;
        if (pop.contains(event.target)) return;
        if (calState.anchorEl && calState.anchorEl.contains(event.target)) return;
        closeCalendarPopover();
      });
      document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && isCalendarPopoverOpen()) {
          var prevAnchor = calState.anchorEl;
          closeCalendarPopover();
          if (prevAnchor && typeof prevAnchor.focus === 'function') prevAnchor.focus();
        }
      });
    }

    return pop;
  }

  function toggleCalendarPopover(triggerEl) {
    var pop = ensureCalendarPopover();
    var wasOpen = isCalendarPopoverOpen();
    var sameAnchor = wasOpen && calState.anchorEl === triggerEl;
    if (sameAnchor) {
      closeCalendarPopover();
      return false;
    }
    calState.anchorEl = triggerEl || null;
    if (!wasOpen) {
      calState.monthKey = '';
      calState.selectedDay = '';
    }
    renderCalendarPopover();
    if (typeof pop.showPopover === 'function' && 'popover' in HTMLElement.prototype) {
      try {
        if (!pop.matches(':popover-open')) {
          pop.showPopover(triggerEl ? { source: triggerEl } : undefined);
        }
      } catch (e) {
        pop.classList.add('is-open');
      }
    } else {
      pop.classList.add('is-open');
    }
    positionCalendarPopover(calState.anchorEl);
    syncCalendarTriggerAria();
    return true;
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
    if (typeof window.syncHideClosedControl === 'function') window.syncHideClosedControl();
    if (typeof window.syncSortControl === 'function') window.syncSortControl();
    renderCarouselChrome();
    ensureButtonLabels(document);
    fitCardActionRows();
    if (isCalendarPopoverOpen()) {
      renderCalendarPopover();
      positionCalendarPopover(calState.anchorEl);
    }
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
    var existing = host.querySelector('.stage-color-editor');
    if (existing) existing.remove();
    var stages = window.NovaData.stageList();
    if (!stages.length) return;
    var editor = document.createElement('div');
    editor.className = 'stage-color-editor';
    var head = document.createElement('p');
    head.className = 'field-hint';
    head.textContent =
      'Палитра отображения: цвет обновляется сразу в превью, а кнопка «Сохранить» внизу фиксирует изменения (кнопка «Отмена» откатывает).';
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
      input.addEventListener('input', function () {
        settings.stageColors = Object.assign({}, settings.stageColors || {}, {
          [String(s.id)]: input.value,
        });
        if (typeof render === 'function') render();
      });
      row.append(name, input);
      editor.appendChild(row);
    });
    var actionsRow = document.createElement('div');
    actionsRow.className = 'stage-color-editor__actions';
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
    var reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'btn btn-sm';
    reset.textContent = 'Сбросить цвета';
    reset.addEventListener('click', function () {
      resetStageColors();
    });
    actionsRow.append(save, reset);
    editor.appendChild(actionsRow);
    host.appendChild(editor);
  }

  function resetStageColors() {
    if (typeof settings !== 'undefined' && settings) {
      settings.stageColors = {};
    }
    renderStageColorEditor();
    if (typeof render === 'function') render();
    if (typeof showToast === 'function')
      showToast('Цвета стадий сброшены — нажмите «Сохранить» для фиксации', 'info');
  }
  window.resetStageColors = resetStageColors;
  window.renderStageColorEditor = renderStageColorEditor;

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
      workflow: 'refresh',
      roles: 'user',
      crm: 'file-text',
      deps: 'list',
      absence: 'clock',
      bot: 'send',
      stages: 'grid',
      logs: 'list',
      'extension-sessions': 'package',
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

  function bindCreateAiPaste() {
    if (!document.body.dataset.createPasteBound) {
      document.body.dataset.createPasteBound = 'true';
      document.addEventListener('paste', function (event) {
        var clipboard = event.clipboardData;
        var text = clipboard ? String(clipboard.getData('text') || '').trim() : '';
        var createModal = document.getElementById('modal-create');
        var dataModal = document.getElementById('modal-data');
        var inCreate = !!(createModal && createModal.style.display === 'flex');
        var inData = !!(dataModal && dataModal.style.display === 'flex');
        if (!inCreate && !inData) return;

        if (text && typeof window.parseClipboardCapturePayload === 'function') {
          var isTaggedJson = text.charAt(0) === '{' && text.indexOf('"zakupkiCapture"') !== -1;
          var tag = String((event.target && event.target.tagName) || '').toLowerCase();
          var inField = tag === 'input' || tag === 'textarea';
          if (isTaggedJson || !inField) {
            var captured = window.parseClipboardCapturePayload(text);
            if (captured && captured.length) {
              event.preventDefault();
              if (inData && typeof window.applyPastedCapturesToDataModal === 'function') {
                window.applyPastedCapturesToDataModal(captured);
              } else if (
                inCreate &&
                typeof window.applyPastedCapturesToCreateModal === 'function'
              ) {
                window.applyPastedCapturesToCreateModal(captured);
              }
            }
          }
        }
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
      if (isCalendarPopoverOpen()) positionCalendarPopover(calState.anchorEl);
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
    toggleCalendarPopover: toggleCalendarPopover,
    buildPurchaseCalendarData: buildPurchaseCalendarData,
    closeCalendarPopover: closeCalendarPopover,
  };

  window.toggleStageLegend = toggleStageLegend;
  window.openAdminOrMenu = openAdminOrMenu;
  window.resetPurchaseFilters = resetPurchaseFilters;
  window.clearStageFilter = clearStageFilter;

  if (document.readyState === 'complete') {
    init();
  } else {
    document.addEventListener('DOMContentLoaded', init);
  }
})();
