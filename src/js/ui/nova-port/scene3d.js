/* global THREE */
/* ============================================================
   scene3d.js — 3D-карусель смарт-паллетов и карго-боксов «Альтернатива»
   с открывающейся крышкой и OLED-экраном (электронная накладная).
   Реализация в стеке проекта: vanilla JS + Three.js + CSS
   (без React/Tailwind, чтобы сохранить сборку в один index.html).

   - ровно 5 видимых карго-боксов (VISIBLE_RANGE = 2);
   - усиленный стальной смарт-паллет с рифлёной палубой под активным боксом;
   - корпус #003594 с полым отсеком, EVA-ложементом, 3 модульными кейсами
     и откидной крышкой (открывается в детальном просмотре #modal-view);
   - стальные уголки, нейлоновые стяжки и 3 индустриальных шильда «Альтернатива»;
   - фронтальный OLED 1024×640 с увеличенным читаемым шрифтом;
   - сохранены освещение, QUALITY-оптимизация и on-demand idle-рендер.
   ============================================================ */

(function () {
  'use strict';

  var SOFTWARE_RE = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;
  var VISIBLE_RANGE = 2;

  // Габариты стального смарт-паллета и открывающегося карго-бокса
  var PALLET_W = 2.28;
  var PALLET_D = 1.6;
  var PALLET_H = 0.2;
  var PALLET_BASE_Y = -0.802;

  var CRATE_W = 1.98;
  var CRATE_D = 1.34;
  var CRATE_H = 1.28;
  var CRATE_BOTTOM_Y = PALLET_BASE_Y + PALLET_H; // -0.602 (стык вровень с палубой паллета)
  var CRATE_TOP_Y = CRATE_BOTTOM_Y + CRATE_H; // 0.678
  var CRATE_CENTER_Y = (CRATE_BOTTOM_Y + CRATE_TOP_Y) / 2; // 0.038
  var CRATE_TUB_TOP_Y = CRATE_TOP_Y - 0.08; // 0.598 (линия разъёма откидной крышки)
  var LID_HINGE_Z = -(CRATE_D / 2 + 0.0175); // -0.6875 (задняя ось петель крышки)
  var SCREEN_CENTER_Y = (CRATE_BOTTOM_Y + CRATE_TUB_TOP_Y) / 2; // -0.002 (центр передней грани)

  var STEP_X = 2.75;
  var HERO_SCALE = 1.26;
  var SIDE_SCALE = 0.8;
  var BRAND_BLUE = '#003594';

  var SCREEN_W = 1024;
  var SCREEN_H = 640;

  var INTENT_COLORS = {
    approve: '#16a34a',
    rework: '#ff6d00',
    reject: '#dc2626',
    invoice: '',
    spin: '',
    details: '',
    edit: '',
  };

  var INTENT_TEXT = {
    approve: '▶ СОГЛАСОВАТЬ → СЛЕДУЮЩАЯ СТАДИЯ',
    rework: '↺ ОТПРАВИТЬ НА КОРРЕКТИРОВКУ (ST-04)',
    reject: '✕ ОТКЛОНИТЬ ЗАЯВКУ (ST-09)',
    spin: '↻ СМКА® · 360° ИНСПЕКЦИЯ НАБИВКИ',
    details: '▥ ДЕТАЛИ ЗАЯВКИ',
    edit: '✎ РЕДАКТИРОВАТЬ ДАННЫЕ',
  };

  var QUALITY = {
    software: {
      pixelRatio: 1,
      shadows: false,
      antialias: false,
      screenW: 512,
      aniso: 1,
      screws: false,
    },
    low: {
      pixelRatio: 1.5,
      shadows: false,
      antialias: false,
      screenW: 768,
      aniso: 2,
      screws: true,
    },
    high: {
      pixelRatio: 2,
      shadows: true,
      antialias: true,
      screenW: 1024,
      aniso: 8,
      screws: true,
    },
  };

  var state = {
    ready: false,
    available: false,
    software: false,
    quality: 'high',
    config: QUALITY.high,
    disposed: false,
    renderer: null,
    scene: null,
    camera: null,
    envTex: null,
    clock: null,
    frameId: 0,
    timeoutId: 0,
    scheduled: false,
    paused: false,
    width: 0,
    height: 0,
    dataVersion: 0,
    syncedVersion: -1,
    entries: [],
    itemMap: null,
    cassetteList: [],
    raycaster: null,
    pointer: { x: 0, y: 0 },
    pointerSmooth: { x: 0, y: 0 },
    isDragging: false,
    dragStartX: 0,
    dragStartY: 0,
    dragMoved: false,
    dragRotY: 0,
    dragRotX: 0,
    userDragYaw: 0,
    userDragPitch: 0,
    spinVelocity: 0,
    spinYaw: 0,
    lidAngle: 0,
    detailLift: 0,
    activePointerId: null,
    hoverEl: null,
    focusEl: null,
    raycastList: [],
    reducedMotion: false,
    idle: false,
    lastScreenRefresh: 0,
    keyLight: null,
    mutationObserver: null,
    modalObserver: null,
    fenceSync: null,
    screenRefreshTimer: null,
    lastHoverCheck: 0,
    intentKey: '',
    hintTimer: 0,
    lastStageCode: null,
    lastActiveId: '',
    carouselPos: -1,
    carouselLen: 0,
    lastStepDir: 0,
    cassetteMap: null,
    activePallet: null,
    ground: null,
    shared: null,
    resizeObserver: null,
    intersectionObserver: null,
    viewportEl: null,
    listeners: [],
    domEl: null,
    screenMirrorEl: null,
    screenMirrorText: '',
    screenMirrorTimer: null,
    pagerEl: null,
    pagerPrevEl: null,
    pagerNextEl: null,
    pagerStatusEl: null,
    pagerText: '',
  };

  var _vec2 = new THREE.Vector2();
  var _tmpColor = new THREE.Color();

  function detectQuality(software) {
    if (software) return 'software';
    var cores = navigator.hardwareConcurrency || 8;
    var memory = navigator.deviceMemory || 8;
    var mobile = window.matchMedia && window.matchMedia('(max-width: 767px)').matches;
    if (cores <= 4 || memory <= 4 || mobile) return 'low';
    return 'high';
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function dampFactor(delta, rate, reduced) {
    return reduced ? 1 : 1 - Math.exp(-rate * delta);
  }

  function screenIntentFor(id) {
    return id === activeId() ? state.intentKey : '';
  }

  function resetScreenIntents(previousId, currentId) {
    [previousId, currentId].forEach(function (id) {
      if (!id) return;
      var cassette = state.cassetteMap ? state.cassetteMap.get(id) : null;
      var item = state.itemMap ? state.itemMap[id] : null;
      if (cassette && item) updateScreen(cassette, item, '');
    });
  }

  function computePixelRatio(w, h, software, shadows, maxRatio) {
    var budget = software ? 900000 : shadows ? 2600000 : 1400000;
    var ratio = Math.min(maxRatio, Math.sqrt(budget / Math.max(1, w * h)));
    return Math.max(0.25, Math.min(ratio, maxRatio));
  }

  function listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    state.listeners.push([target, type, fn, opts]);
  }

  function unlistenAll() {
    state.listeners.forEach(function (l) {
      try {
        l[0].removeEventListener(l[1], l[2], l[3]);
      } catch (e) {
        /* noop */
      }
    });
    state.listeners = [];
  }

  function detectSoftwareGl() {
    try {
      var canvas = document.createElement('canvas');
      var gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (!gl) return true;
      var ext = gl.getExtension('WEBGL_debug_renderer_info');
      var param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      var gpu = String(gl.getParameter(param) || '');
      var lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return SOFTWARE_RE.test(gpu);
    } catch (e) {
      return true;
    }
  }

  // ── Слайды и данные ─────────────────────────────────────

  function slides() {
    var container = document.getElementById('app-container');
    return container
      ? Array.prototype.slice.call(container.querySelectorAll('.carousel__item'))
      : [];
  }

  function activeSlide() {
    var container = document.getElementById('app-container');
    return container ? container.querySelector('.carousel__item.is-active') : null;
  }

  function buildItemMap() {
    var map = Object.create(null);
    if (typeof items !== 'undefined' && Array.isArray(items)) {
      for (var i = 0; i < items.length; i += 1) map[String(items[i].id)] = items[i];
    }
    return map;
  }

  function ensureActiveEntry() {
    var active = activeSlide();
    if (!active || !state.itemMap) return;
    if (state.itemMap[String(active.dataset.id)]) return;
    var fallback = slides().find(function (slide) {
      return state.itemMap[String(slide.dataset.id)];
    });
    if (!fallback) return;
    console.warn('Активная закупка отсутствует в items; переключаюсь на', fallback.dataset.id);
    activateSlide(String(fallback.dataset.id));
  }

  function syncSceneData() {
    state.itemMap = buildItemMap();
    ensureActiveEntry();
    var list = slides();
    state.entries = [];
    for (var i = 0; i < list.length; i += 1) {
      var id = String(list[i].dataset.id);
      var item = state.itemMap[id];
      if (item) state.entries.push({ id: id, item: item });
    }
    syncCassettes();
    if (activeId() === state.lastActiveId) renderDock();
    // Фильтр/смена данных могут изменить длину списка при том же active id:
    // индекс и pager обязаны отражать актуальный отфильтрованный список.
    updateStageMeta();
    state.syncedVersion = state.dataVersion;
  }

  function activeId() {
    var slide = activeSlide();
    return slide ? String(slide.dataset.id) : '';
  }

  function activateSlide(id) {
    var list = slides();
    var index = list.findIndex(function (s) {
      return String(s.dataset.id) === String(id);
    });
    if (index < 0) return;
    state.lastStepDir = 0;
    var dots = document.querySelectorAll('#app-container .carousel-dot');
    if (dots[index]) dots[index].click();
  }

  function step(direction) {
    state.lastStepDir = direction > 0 ? 1 : -1;
    var selector = direction < 0 ? '.carousel-arrow--prev' : '.carousel-arrow--next';
    var arrow = document.querySelector(selector);
    if (arrow && !arrow.disabled) arrow.click();
  }

  function isDetailViewOpen() {
    var modal = document.getElementById('modal-view');
    if (!modal) return false;
    var disp = modal.style.display;
    return disp === 'flex' || disp === 'block';
  }

  // ── Утилиты подписей ───────────────────────────────────

  function money(value) {
    if (typeof formatMoney === 'function') return formatMoney(value);
    return Number(value || 0).toLocaleString('ru-RU') + ' ₽';
  }

  function truncate(str, max) {
    if (max <= 0) return '';
    var chars = Array.from(String(str || ''));
    if (chars.length <= max) return chars.join('');
    return chars.slice(0, max - 1).join('') + '…';
  }

  function truncateToWidth(ctx, text, maxW) {
    var chars = Array.from(String(text || ''));
    if (ctx.measureText(chars.join('')).width <= maxW) return chars.join('');
    if (ctx.measureText('…').width > maxW) return '';
    while (chars.length && ctx.measureText(chars.join('') + '…').width > maxW) {
      chars.pop();
    }
    return chars.join('') + '…';
  }

  function displayValue(item, field, kind) {
    if (typeof getDisplayValue === 'function') return getDisplayValue(item, field, kind) || '—';
    return '—';
  }

  function fitFont(ctx, text, maxW, size, family, weight, minSize) {
    var s = size;
    var floor = minSize || 10;
    for (;;) {
      ctx.font = (weight || 500) + ' ' + s + 'px ' + family;
      if (ctx.measureText(text).width <= maxW || s <= floor) return s;
      s -= 2;
    }
  }

  function wrapText(ctx, text, maxW, maxLines) {
    var words = String(text || '')
      .split(/\s+/)
      .filter(Boolean);
    var lines = [];
    var line = '';
    var fits = function (value) {
      return ctx.measureText(value).width <= maxW;
    };
    for (var i = 0; i < words.length && lines.length < maxLines; i += 1) {
      var word = words[i];
      var candidate = line ? line + ' ' + word : word;
      if (fits(candidate)) {
        line = candidate;
        continue;
      }
      if (line) {
        lines.push(line);
        line = '';
        if (lines.length >= maxLines) break;
      }
      if (fits(word)) {
        line = word;
        continue;
      }
      var chars = Array.from(word);
      var chunk = '';
      for (var j = 0; j < chars.length; j += 1) {
        if (!fits(chunk + chars[j]) && chunk) {
          lines.push(chunk);
          chunk = '';
          if (lines.length >= maxLines) break;
        }
        chunk += chars[j];
      }
      line = chunk;
    }
    if (line && lines.length < maxLines) lines.push(line);
    if (lines.length === maxLines && lines.join(' ').length < words.join(' ').length) {
      lines[maxLines - 1] = truncateToWidth(ctx, lines[maxLines - 1] + '…', maxW);
    }
    return lines;
  }

  function drawFittedText(ctx, text, x, y, maxW, size, family, weight, minSize) {
    fitFont(ctx, text, maxW, size, family, weight, minSize);
    ctx.fillText(truncateToWidth(ctx, text, maxW), x, y);
  }

  // ── OLED-экран ─────────────────────────────────────────

  function intentBanner(item, intentKey) {
    if (!intentKey) return null;
    if (intentKey === 'invoice') {
      var info = getFileInfo(item, actualFields.fileInvoice);
      var delivery = parseAmount(item[actualFields.amountDelivery]) || 0;
      var product = parseAmount(item[actualFields.amountProduct]) || 0;
      return {
        title: info && info.name ? truncate(info.name, 40) : 'Счёт закупки',
        sub: 'Товар: ' + money(product) + ' · Доставка: ' + money(delivery),
        tone: window.NovaData.getNovaStageMeta(item).color,
      };
    }
    if (intentKey.indexOf('custom:') === 0) {
      var parts = intentKey.split(':');
      var toneKey = parts[1];
      var labelText = parts.slice(2).join(':');
      var meta = window.NovaData ? window.NovaData.getNovaStageMeta(item) : { color: '#003594' };
      var color =
        toneKey === 'approve'
          ? '#16a34a'
          : toneKey === 'rework'
            ? '#ff6d00'
            : toneKey === 'reject'
              ? '#dc2626'
              : toneKey === 'stage'
                ? meta.color
                : '#2563eb';
      return {
        title: labelText.toUpperCase(),
        sub: '',
        tone: color,
      };
    }
    if (INTENT_TEXT[intentKey]) {
      return {
        title: INTENT_TEXT[intentKey],
        sub: '',
        tone: INTENT_COLORS[intentKey] || window.NovaData.getNovaStageMeta(item).color,
      };
    }
    return null;
  }

  function departmentForScreen(item) {
    var dept = '';
    if (typeof getDisplayValue === 'function' && actualFields.dept) {
      dept = getDisplayValue(item, actualFields.dept, 'dept');
    }
    if ((!dept || dept === '—') && typeof getCreatorInfo === 'function') {
      dept = getCreatorInfo(item).dept || '';
    }
    if ((!dept || dept === '—') && typeof userDepts !== 'undefined') {
      var mgr = item[actualFields.manager];
      var mgrId = Array.isArray(mgr) ? mgr[0] : mgr;
      if (mgrId) dept = userDepts[mgrId] || '';
    }
    if ((!dept || dept === '—') && typeof userDepts !== 'undefined' && currentUser) {
      dept = userDepts[currentUser.ID] || '';
    }
    return dept && dept !== '—' ? String(dept) : 'ОТДЕЛ НЕ УКАЗАН';
  }

  function resolveScreenPrimaryAction(item) {
    if (typeof document === 'undefined') return null;
    var scope = document.querySelector(
      `#app-container .carousel__item[data-id="${item.id}"] .purchase-card`,
    );
    if (!scope) return null;
    var mainBtn = scope.querySelector(
      '.purchase-card__actions-main button, .purchase-card__actions-main a',
    );
    if (!mainBtn) return null;
    var label = (
      mainBtn.textContent ||
      mainBtn.title ||
      mainBtn.getAttribute('aria-label') ||
      ''
    ).trim();
    if (!label) return null;
    var meta = window.NovaData
      ? window.NovaData.getNovaStageMeta(item)
      : { color: '#003594', text: '#fff' };
    var tone = 'info';
    if (
      /оплат|соглас|утверд|одобр|выбрат/i.test(label) ||
      mainBtn.classList.contains('purchase-card__action--approve')
    )
      tone = 'approve';
    else if (
      /доработ|коррект|исправ/i.test(label) ||
      mainBtn.classList.contains('purchase-card__btn--rework')
    )
      tone = 'rework';
    else if (
      /откл|отказ|отмен|удал/i.test(label) ||
      mainBtn.classList.contains('purchase-card__action--reject')
    )
      tone = 'reject';
    else if (
      /загруз|заполн|подтверд/i.test(label) ||
      mainBtn.classList.contains('purchase-card__btn--stage')
    )
      tone = 'stage';

    var color =
      tone === 'approve'
        ? '#16a34a'
        : tone === 'rework'
          ? '#ff6d00'
          : tone === 'reject'
            ? '#dc2626'
            : tone === 'stage'
              ? meta.color
              : '#2563eb';
    var textColor = tone === 'stage' ? meta.text : '#ffffff';
    return { label: label.toUpperCase(), color: color, textColor: textColor };
  }

  function drawScreenCanvas(canvas, item, intentKey) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var w = SCREEN_W;
    var h = SCREEN_H;
    var scale = canvas.width / w;
    var meta = window.NovaData
      ? window.NovaData.getNovaStageMeta(item)
      : { color: '#B0B2B5', code: 'ST-01', label: 'Стадия', text: '#141414', order: 1 };
    var mono = '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    var sans = '"IBM Plex Sans", -apple-system, BlinkMacSystemFont, sans-serif';

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#060709';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.scale(scale, scale);

    // Верхняя акцентная полоса стадии (акценты стадий строго на экране)
    ctx.fillStyle = meta.color;
    ctx.fillRect(0, 0, w, 12);

    // Тонкая рамка OLED-панели
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    // Номер закупки (увеличенный масштаб)
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 64px ' + mono;
    ctx.fillText(truncateToWidth(ctx, '№' + String(item.id), 220), 52, 84);

    // Плашка стадии (считается до отдела, чтобы отдел не залезал под неё)
    var stageText = meta.code + ' · ' + String(meta.shortName || meta.label).toUpperCase();
    ctx.font = '700 26px ' + mono;
    var pillW = Math.min(390, ctx.measureText(stageText).width + 42);
    stageText = truncateToWidth(ctx, stageText, pillW - 42);
    var pillH = 56;
    var pillX = w - 52 - pillW;
    var pillY = 48;

    // Реальный отдел
    var dept = departmentForScreen(item).toUpperCase();
    ctx.fillStyle = '#f1f5f9';
    ctx.font = '700 25px ' + mono;
    var deptMax = pillX - 280 - 16;
    ctx.fillText(truncateToWidth(ctx, dept, deptMax), 280, 84);

    // Плашка стадии
    ctx.fillStyle = meta.color;
    ctx.fillRect(pillX, pillY, pillW, pillH);
    ctx.fillStyle = meta.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stageText, pillX + pillW / 2, pillY + pillH / 2 + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Раздел бейджем и направление
    var section = displayValue(item, actualFields.section, 'enum');
    var direction = displayValue(item, actualFields.direction, 'enum');
    ctx.font = '600 22px ' + mono;
    var sectionText = truncateToWidth(ctx, String(section).toUpperCase(), 282);
    var badgeW = Math.min(310, ctx.measureText(sectionText).width + 28);
    ctx.strokeStyle = 'rgba(255,255,255,0.24)';
    ctx.lineWidth = 2;
    ctx.strokeRect(52, 124, badgeW, 42);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(sectionText, 66, 152);
    ctx.font = '600 26px ' + sans;
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(
      truncateToWidth(ctx, String(direction).toUpperCase(), Math.max(0, w - 122 - badgeW)),
      52 + badgeW + 18,
      154,
    );

    // Разделитель
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(52, 182);
    ctx.lineTo(w - 52, 182);
    ctx.stroke();

    // Центральный блок
    var banner = intentBanner(item, intentKey);
    if (banner) {
      ctx.strokeStyle = banner.tone;
      ctx.lineWidth = 3;
      ctx.fillStyle = hexToRgba(banner.tone, 0.14);
      ctx.fillRect(52, 208, w - 104, 168);
      ctx.strokeRect(52, 208, w - 104, 168);
      ctx.fillStyle = '#ffffff';
      drawFittedText(ctx, banner.title, 72, 276, w - 140, 34, mono, 700, 16);
      if (banner.sub) {
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '500 25px ' + sans;
        ctx.fillText(truncateToWidth(ctx, banner.sub, w - 140), 72, 328);
      }
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 21px ' + mono;
      ctx.fillText('ЧТО НУЖНО ЗАКУПИТЬ', 52, 206);
      var actionChip =
        typeof resolveScreenPrimaryAction === 'function' ? resolveScreenPrimaryAction(item) : null;
      if (actionChip) {
        ctx.font = '700 16px ' + mono;
        var chipW = ctx.measureText(actionChip.label).width + 24;
        var chipH = 32;
        var chipX = w - 52 - chipW;
        var chipY = 188;
        ctx.fillStyle = actionChip.color;
        ctx.fillRect(chipX, chipY, chipW, chipH);
        ctx.fillStyle = actionChip.textColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(actionChip.label, chipX + chipW / 2, chipY + chipH / 2 + 1);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
      }
      var desc = typeof getShortDesc === 'function' ? getShortDesc(item) : '';
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 40px ' + sans;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      var lines = wrapText(ctx, desc, w - 104, 3);
      var lineH = 50;
      var bandTop = 230;
      var bandBottom = 432;
      var startY =
        lines.length <= 2
          ? Math.round(bandTop + (bandBottom - bandTop - lines.length * lineH) / 2)
          : 234;
      var curY = startY;
      lines.forEach(function (line) {
        ctx.fillText(line, 52, curY);
        curY += lineH;
      });
      ctx.textBaseline = 'alphabetic';
    }

    // Нижний разделитель
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(52, 434);
    ctx.lineTo(w - 52, 434);
    ctx.stroke();

    // Итоговая сумма
    var total = typeof calculateTotalAmount === 'function' ? calculateTotalAmount(item) : 0;
    var totalText = money(total);
    ctx.fillStyle = '#ffffff';
    drawFittedText(ctx, totalText, 52, 524, 560, 78, sans, 700, 32);

    // Срок
    var rawDeadline = item[actualFields.deadlineZakup];
    var deadlineText =
      typeof getDeadlineDisplay === 'function' ? getDeadlineDisplay(rawDeadline, false) : '—';
    var overdue =
      window.NovaData && window.NovaData.isPurchaseOverdue
        ? window.NovaData.isPurchaseOverdue(item)
        : rawDeadline && new Date(rawDeadline).getTime() < Date.now();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = overdue ? '#ff6b6b' : '#94a3b8';
    ctx.font = '700 23px ' + mono;
    ctx.fillText(overdue ? 'ПРОСРОЧЕНО' : 'СРОК ДО', w - 52, 470);
    ctx.fillStyle = overdue ? '#ff8787' : '#e2e8f0';
    ctx.font = '700 36px ' + mono;
    ctx.fillText(truncateToWidth(ctx, deadlineText, 240), w - 52, 506);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Подпись электронной накладной
    ctx.fillStyle = 'rgba(255,255,255,0.44)';
    ctx.font = '500 16px ' + mono;
    ctx.fillText(
      truncateToWidth(ctx, 'ЭЛЕКТРОННАЯ ТРАНСПОРТНАЯ НАКЛАДНАЯ · ЦИФРОВОЙ ПУТЕВОЙ ЛИСТ', w - 104),
      52,
      606,
    );

    // Рубиновый тон при отказе
    if (intentKey === 'reject') {
      ctx.fillStyle = 'rgba(220, 38, 38, 0.12)';
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }

  function hexToRgba(hex, alpha) {
    var c = String(hex || '#141414').replace('#', '');
    var full =
      c.length === 3
        ? c
            .split('')
            .map(function (x) {
              return x + x;
            })
            .join('')
        : c;
    if (full.length !== 6) return 'rgba(20,20,20,' + alpha + ')';
    var r = parseInt(full.slice(0, 2), 16);
    var g = parseInt(full.slice(2, 4), 16);
    var b = parseInt(full.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }

  // ── Геометрия смарт-паллета и карго-бокса ──────────────

  function toCompatiblePart(geo, keepUv) {
    var nonIndexed = geo.index ? geo.toNonIndexed() : geo;
    if (nonIndexed !== geo) geo.dispose();
    if (!keepUv && nonIndexed.hasAttribute('uv')) {
      nonIndexed.deleteAttribute('uv');
    }
    if (!nonIndexed.hasAttribute('normal')) {
      nonIndexed.computeVertexNormals();
    }
    return nonIndexed;
  }

  function mergeGeometries(parts, keepUv) {
    var totalVerts = 0;
    var i;
    for (i = 0; i < parts.length; i += 1) {
      totalVerts += parts[i].attributes.position.count;
    }
    var positions = new Float32Array(totalVerts * 3);
    var normals = new Float32Array(totalVerts * 3);
    var uvs = keepUv ? new Float32Array(totalVerts * 2) : null;
    var vertOffset = 0;

    for (i = 0; i < parts.length; i += 1) {
      var part = parts[i];
      var posArr = part.attributes.position.array;
      var normArr = part.attributes.normal.array;
      positions.set(posArr, vertOffset * 3);
      normals.set(normArr, vertOffset * 3);
      if (uvs && part.attributes.uv) {
        uvs.set(part.attributes.uv.array, vertOffset * 2);
      }
      vertOffset += part.attributes.position.count;
      part.dispose();
    }

    var merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    if (uvs) merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return merged;
  }

  function buildIndustrialPalletGeometries() {
    var chassisParts = [];
    var deckParts = [];
    var steelParts = [];
    var brandParts = [];

    // 1. Три продольные стальные полозья-опоры под погрузчик
    var skidW = 0.22;
    var skidH = 0.036;
    var skidY = PALLET_BASE_Y + skidH / 2;
    var skidXs = [-0.96, 0, 0.96];
    var xi;
    var zi;

    for (xi = 0; xi < skidXs.length; xi += 1) {
      var skid = new THREE.RoundedBoxGeometry(skidW, skidH, PALLET_D, 1, 0.01);
      skid.translate(skidXs[xi], skidY, 0);
      chassisParts.push(toCompatiblePart(skid, false));
    }

    // 2. Девять массивных опорных тумб (4-сторонний захват вилами)
    var blockW = 0.21;
    var blockH = 0.096;
    var blockD = 0.23;
    var blockY = PALLET_BASE_Y + skidH + blockH / 2;
    var blockZs = [-0.64, 0, 0.64];

    for (xi = 0; xi < skidXs.length; xi += 1) {
      for (zi = 0; zi < blockZs.length; zi += 1) {
        var block = new THREE.RoundedBoxGeometry(blockW, blockH, blockD, 1, 0.014);
        block.translate(skidXs[xi], blockY, blockZs[zi]);
        chassisParts.push(toCompatiblePart(block, false));
      }
    }

    // 3. Верхняя стальная С-образная периметральная рама платформы
    var frameH = 0.052;
    var frameY = PALLET_BASE_Y + skidH + blockH + frameH / 2;
    var upperFrame = new THREE.RoundedBoxGeometry(
      PALLET_W + 0.04,
      frameH,
      PALLET_D + 0.04,
      1,
      0.012,
    );
    upperFrame.translate(0, frameY, 0);
    chassisParts.push(toCompatiblePart(upperFrame, false));

    // 4. Рифлёная антискользящая стальная палуба (верх на CRATE_BOTTOM_Y = -0.602)
    var deckH = 0.016;
    var deckY = CRATE_BOTTOM_Y - deckH / 2;
    var deckPlate = new THREE.RoundedBoxGeometry(PALLET_W - 0.1, deckH, PALLET_D - 0.1, 1, 0.005);
    deckPlate.translate(0, deckY, 0);
    deckParts.push(toCompatiblePart(deckPlate, true));

    // 5. Четыре угловых литых замка и ограничительные упоры под бокс
    var cornerW = 0.22;
    var cornerH = 0.068;
    var cornerD = 0.22;
    var cornerY = frameY + 0.004;
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        var casting = new THREE.RoundedBoxGeometry(cornerW, cornerH, cornerD, 1, 0.014);
        casting.translate(sx * (PALLET_W / 2 - 0.08), cornerY, sz * (PALLET_D / 2 - 0.08));
        steelParts.push(toCompatiblePart(casting, false));

        var lug = new THREE.RoundedBoxGeometry(0.08, 0.026, 0.08, 1, 0.008);
        lug.translate(
          sx * (CRATE_W / 2 + 0.065),
          CRATE_BOTTOM_Y + 0.01,
          sz * (CRATE_D / 2 + 0.065),
        );
        steelParts.push(toCompatiblePart(lug, false));
      });
    });

    // Передние и задние анкерные проушины под стяжки (x = ±0.54)
    [-0.54, 0.54].forEach(function (x) {
      [-1, 1].forEach(function (sz) {
        var anchor = new THREE.RoundedBoxGeometry(0.11, 0.052, 0.042, 1, 0.01);
        anchor.translate(x, frameY + 0.004, sz * (PALLET_D / 2 + 0.025));
        steelParts.push(toCompatiblePart(anchor, false));
      });
    });

    // 6. Фирменные накладные молдинги #003594 по периметру рамы паллета
    var railH = 0.018;
    var railThick = 0.012;
    [-1, 1].forEach(function (sz) {
      var fbRail = new THREE.RoundedBoxGeometry(PALLET_W - 0.44, railH, railThick, 1, 0.004);
      fbRail.translate(0, frameY, sz * (PALLET_D / 2 + 0.022));
      brandParts.push(toCompatiblePart(fbRail, false));
    });
    [-1, 1].forEach(function (sx) {
      var lrRail = new THREE.RoundedBoxGeometry(railThick, railH, PALLET_D - 0.44, 1, 0.004);
      lrRail.translate(sx * (PALLET_W / 2 + 0.022), frameY, 0);
      brandParts.push(toCompatiblePart(lrRail, false));
    });

    return {
      chassisGeo: mergeGeometries(chassisParts, false),
      deckGeo: mergeGeometries(deckParts, true),
      steelTrimGeo: mergeGeometries(steelParts, false),
      brandRailGeo: mergeGeometries(brandParts, false),
    };
  }

  function buildCargoCrateGeometries() {
    var tubParts = [];
    var lidParts = [];
    var foamParts = [];
    var lidFoamParts = [];
    var casesParts = [];
    var tubHwParts = [];
    var lidHwParts = [];
    var tubStrapParts = [];
    var lidStrapParts = [];

    // 1. Полый нижний карго-отсек (дно + 4 толстые стенки с фасками + силовой воротник)
    var tubH = CRATE_TUB_TOP_Y - CRATE_BOTTOM_Y; // 1.20
    var tubCenterY = CRATE_BOTTOM_Y + tubH / 2; // -0.002
    var wallT = 0.14;

    var bottomFloor = new THREE.RoundedBoxGeometry(CRATE_W, 0.14, CRATE_D - 0.004, 2, 0.035);
    bottomFloor.translate(0, CRATE_BOTTOM_Y + 0.07, 0);
    tubParts.push(toCompatiblePart(bottomFloor, false));

    [-1, 1].forEach(function (sz) {
      var fbWall = new THREE.RoundedBoxGeometry(CRATE_W, tubH, wallT, 2, 0.035);
      fbWall.translate(0, tubCenterY, sz * (CRATE_D / 2 - wallT / 2));
      tubParts.push(toCompatiblePart(fbWall, false));
    });

    [-1, 1].forEach(function (sx) {
      var lrWall = new THREE.RoundedBoxGeometry(
        wallT - 0.002,
        tubH,
        CRATE_D - wallT * 1.4,
        2,
        0.025,
      );
      lrWall.translate(sx * (CRATE_W / 2 - wallT / 2), tubCenterY, 0);
      tubParts.push(toCompatiblePart(lrWall, false));
    });

    var baseCollar = new THREE.RoundedBoxGeometry(CRATE_W + 0.035, 0.08, CRATE_D + 0.035, 1, 0.015);
    baseCollar.translate(0, CRATE_BOTTOM_Y + 0.04, 0);
    tubParts.push(toCompatiblePart(baseCollar, false));

    // 2. Откидная крышка (в локальной системе координат lidPivot вокруг задней петли)
    var lidLocalZ = -LID_HINGE_Z; // 0.6875 -> центр в z=0 при закрытой крышке
    var lidCap = new THREE.RoundedBoxGeometry(CRATE_W, 0.08, CRATE_D, 2, 0.03);
    lidCap.translate(0, 0.04, lidLocalZ);
    lidParts.push(toCompatiblePart(lidCap, false));

    var lidRim = new THREE.RoundedBoxGeometry(CRATE_W + 0.035, 0.08, CRATE_D + 0.035, 1, 0.015);
    lidRim.translate(0, 0.06, lidLocalZ);
    lidParts.push(toCompatiblePart(lidRim, false));

    // 3. Внутренний ложемент из плотного EVA-пенополимера и 3 модульных кейса
    var foamBase = new THREE.BoxGeometry(
      CRATE_W - wallT * 2 + 0.02,
      0.64,
      CRATE_D - wallT * 2 + 0.02,
    );
    foamBase.translate(0, -0.1, 0);
    foamParts.push(toCompatiblePart(foamBase, false));

    // Периметральный резиновый уплотнитель по верхнему торцу отсека
    [-1, 1].forEach(function (sz) {
      var sealFB = new THREE.BoxGeometry(CRATE_W - 0.22, 0.03, 0.035);
      sealFB.translate(0, CRATE_TUB_TOP_Y - 0.015, sz * (CRATE_D / 2 - wallT + 0.006));
      foamParts.push(toCompatiblePart(sealFB, false));
    });
    [-1, 1].forEach(function (sx) {
      var sealLR = new THREE.BoxGeometry(0.035, 0.03, CRATE_D - 0.24);
      sealLR.translate(sx * (CRATE_W / 2 - wallT + 0.006), CRATE_TUB_TOP_Y - 0.015, 0);
      foamParts.push(toCompatiblePart(sealLR, false));
    });

    // Внутренний уплотнитель крышки
    var lidFoam = new THREE.RoundedBoxGeometry(CRATE_W - 0.28, 0.026, CRATE_D - 0.28, 1, 0.006);
    lidFoam.translate(0, 0.004, lidLocalZ);
    lidFoamParts.push(toCompatiblePart(lidFoam, false));

    // Три модульных закупочных кейса внутри открываемого отсека
    var case1 = new THREE.RoundedBoxGeometry(0.76, 0.34, 0.92, 1, 0.02);
    case1.translate(-0.41, 0.39, 0);
    casesParts.push(toCompatiblePart(case1, false));

    var case2 = new THREE.RoundedBoxGeometry(0.76, 0.32, 0.44, 1, 0.02);
    case2.translate(0.41, 0.38, 0.24);
    casesParts.push(toCompatiblePart(case2, false));

    var case3 = new THREE.RoundedBoxGeometry(0.76, 0.35, 0.44, 1, 0.02);
    case3.translate(0.41, 0.395, -0.24);
    casesParts.push(toCompatiblePart(case3, false));

    // 4. Аккуратные L-образные стальные угловые накладки, разделённые на корпус и крышку
    var rimHalfW = (CRATE_W + 0.035) / 2; // 1.0075
    var rimHalfD = (CRATE_D + 0.035) / 2; // 0.6875
    var topOuterY = CRATE_TOP_Y + 0.02; // 0.698
    var botOuterY = CRATE_BOTTOM_Y; // -0.602

    var armLen = 0.125; // заканчиваются на 0.8825 — чисто снаружи OLED-рамки (0.85)
    var flangeH = 0.072;
    var botPillarH = 0.135;
    var topPillarH = 0.1; // заканчиваются точно по линии разъёма крышки CRATE_TUB_TOP_Y
    var cornerW = 0.054;
    var thick = 0.014;

    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sy) {
        [-1, 1].forEach(function (sz) {
          var rimBandY = sy > 0 ? topOuterY - flangeH / 2 + thick * 0.45 : botOuterY + flangeH / 2;
          // Стойка — только часть вне фланца по Y: иначе их грани на одной плоскости копланарны.
          var pillarLo = sy > 0 ? topOuterY + thick * 0.45 - topPillarH : botOuterY + flangeH;
          var pillarHi = sy > 0 ? topOuterY + thick * 0.45 - flangeH : botOuterY + botPillarH;
          var pillarH = pillarHi - pillarLo;
          var pillarY = pillarLo + pillarH / 2;

          var faceZ = sz * (rimHalfD + thick * 0.45);
          var faceX = sx * (rimHalfW + thick * 0.45);
          var yShift = sy > 0 ? -CRATE_TUB_TOP_Y : 0;
          var zShift = sy > 0 ? lidLocalZ : 0;
          var targetHw = sy > 0 ? lidHwParts : tubHwParts;

          if (sy > 0) {
            var capY = topOuterY + thick * 0.45;
            var capX = new THREE.RoundedBoxGeometry(armLen, thick, cornerW, 1, 0.004);
            capX.translate(
              sx * (rimHalfW + thick * 0.45 - armLen / 2),
              capY + yShift,
              sz * (rimHalfD + thick * 0.45 - cornerW / 2) + zShift,
            );
            targetHw.push(toCompatiblePart(capX, false));

            // capZ укорочен на угол: верхний квадрат угла целиком у capX, без дубля граней.
            var capZ = new THREE.RoundedBoxGeometry(cornerW, thick, armLen - cornerW, 1, 0.004);
            capZ.translate(
              sx * (rimHalfW + thick * 0.45 - cornerW / 2),
              capY + yShift,
              sz * (rimHalfD + thick * 0.45 - (armLen + cornerW) / 2) + zShift,
            );
            targetHw.push(toCompatiblePart(capZ, false));
          }

          var frontRim = new THREE.RoundedBoxGeometry(armLen, flangeH, thick, 1, 0.004);
          frontRim.translate(
            sx * (rimHalfW + thick * 0.45 - armLen / 2),
            rimBandY + yShift,
            faceZ + zShift,
          );
          targetHw.push(toCompatiblePart(frontRim, false));

          var frontPillar = new THREE.RoundedBoxGeometry(cornerW, pillarH, thick, 1, 0.004);
          frontPillar.translate(
            sx * (rimHalfW + thick * 0.45 - cornerW / 2),
            pillarY + yShift,
            faceZ + zShift,
          );
          targetHw.push(toCompatiblePart(frontPillar, false));

          var sideRim = new THREE.RoundedBoxGeometry(thick, flangeH, armLen, 1, 0.004);
          sideRim.translate(
            faceX,
            rimBandY + yShift,
            sz * (rimHalfD + thick * 0.45 - armLen / 2) + zShift,
          );
          targetHw.push(toCompatiblePart(sideRim, false));

          var sidePillar = new THREE.RoundedBoxGeometry(thick, pillarH, cornerW, 1, 0.004);
          sidePillar.translate(
            faceX,
            pillarY + yShift,
            sz * (rimHalfD + thick * 0.45 - cornerW / 2) + zShift,
          );
          targetHw.push(toCompatiblePart(sidePillar, false));
        });
      });
    });

    // Задние натяжители стяжек, петли крышки и передние замки-защёлки
    var strapXs = [-0.54, 0.54];
    strapXs.forEach(function (x) {
      var buckle = new THREE.RoundedBoxGeometry(0.095, 0.13, 0.045, 1, 0.015);
      buckle.translate(x, CRATE_BOTTOM_Y + 0.36, -(CRATE_D / 2 + 0.036));
      tubHwParts.push(toCompatiblePart(buckle, false));

      var hingeKnuckle = new THREE.RoundedBoxGeometry(0.09, 0.045, 0.035, 1, 0.01);
      hingeKnuckle.translate(x, CRATE_TUB_TOP_Y - 0.01, LID_HINGE_Z + 0.0035);
      tubHwParts.push(toCompatiblePart(hingeKnuckle, false));

      var lidLatch = new THREE.RoundedBoxGeometry(0.088, 0.056, 0.032, 1, 0.008);
      lidLatch.translate(x, 0.045, lidLocalZ * 2 + 0.012);
      lidHwParts.push(toCompatiblePart(lidLatch, false));
    });

    // Металлические ручки на внутренних модульных кейсах
    [
      [-0.41, 0, 0.56],
      [0.41, 0.24, 0.54],
      [0.41, -0.24, 0.57],
    ].forEach(function (entry) {
      var handle = new THREE.RoundedBoxGeometry(0.2, 0.022, 0.04, 1, 0.006);
      handle.translate(entry[0], entry[2] + 0.006, entry[1]);
      tubHwParts.push(toCompatiblePart(handle, false));
    });

    // 5. Нейлоновые грузовые стяжки, аккуратно разделённые по линии разъёма крышки
    var strapW = 0.055;
    var strapThick = 0.016;
    var tubStrapH = CRATE_TUB_TOP_Y - (CRATE_BOTTOM_Y - 0.02); // 1.22
    var tubStrapY = (CRATE_BOTTOM_Y - 0.02 + CRATE_TUB_TOP_Y) / 2; // -0.012
    var lidStrapH = CRATE_TOP_Y + 0.02 - CRATE_TUB_TOP_Y; // 0.10

    strapXs.forEach(function (x) {
      var strapFront = new THREE.BoxGeometry(strapW, tubStrapH, strapThick);
      strapFront.translate(x, tubStrapY, CRATE_D / 2 + 0.018);
      tubStrapParts.push(toCompatiblePart(strapFront, false));

      var strapBack = new THREE.BoxGeometry(strapW, tubStrapH, strapThick);
      strapBack.translate(x, tubStrapY, -(CRATE_D / 2 + 0.018));
      tubStrapParts.push(toCompatiblePart(strapBack, false));

      var strapBottom = new THREE.BoxGeometry(strapW, strapThick, CRATE_D + 0.055);
      strapBottom.translate(x, CRATE_BOTTOM_Y - 0.018, 0);
      tubStrapParts.push(toCompatiblePart(strapBottom, false));

      var lidFrontStrap = new THREE.BoxGeometry(strapW, lidStrapH, strapThick);
      lidFrontStrap.translate(x, lidStrapH / 2, CRATE_D / 2 + 0.018 + lidLocalZ);
      lidStrapParts.push(toCompatiblePart(lidFrontStrap, false));

      var backStrapStart = 0.016;
      var backStrapH = lidStrapH - backStrapStart;
      var lidBackStrap = new THREE.BoxGeometry(strapW, backStrapH, strapThick);
      lidBackStrap.translate(
        x,
        backStrapStart + backStrapH / 2,
        -(CRATE_D / 2 + 0.018) + lidLocalZ,
      );
      lidStrapParts.push(toCompatiblePart(lidBackStrap, false));

      var strapTop = new THREE.BoxGeometry(strapW, strapThick, CRATE_D + 0.052);
      strapTop.translate(x, lidStrapH - 0.002, lidLocalZ);
      lidStrapParts.push(toCompatiblePart(strapTop, false));
    });

    return {
      tubGeo: mergeGeometries(tubParts, false),
      lidGeo: mergeGeometries(lidParts, false),
      interiorFoamGeo: mergeGeometries(foamParts, false),
      interiorLidFoamGeo: mergeGeometries(lidFoamParts, false),
      interiorCasesGeo: mergeGeometries(casesParts, false),
      tubHardwareGeo: mergeGeometries(tubHwParts, false),
      lidHardwareGeo: mergeGeometries(lidHwParts, false),
      tubStrapsGeo: mergeGeometries(tubStrapParts, false),
      lidStrapsGeo: mergeGeometries(lidStrapParts, false),
    };
  }

  function createIndustrialDeckTextures() {
    var mapCanvas = document.createElement('canvas');
    mapCanvas.width = 512;
    mapCanvas.height = 512;
    var mCtx = mapCanvas.getContext('2d');

    var bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = 512;
    bumpCanvas.height = 512;
    var bCtx = bumpCanvas.getContext('2d');

    if (mCtx && bCtx) {
      mCtx.fillStyle = '#2d333d';
      mCtx.fillRect(0, 0, 512, 512);

      bCtx.fillStyle = '#606060';
      bCtx.fillRect(0, 0, 512, 512);

      mCtx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
      mCtx.lineWidth = 1;
      for (var y = 0; y < 512; y += 6) {
        mCtx.beginPath();
        mCtx.moveTo(0, y);
        mCtx.lineTo(512, y);
        mCtx.stroke();
      }

      var stepPx = 32;
      for (var row = 0; row < 512 / stepPx; row += 1) {
        for (var col = 0; col < 512 / stepPx; col += 1) {
          var cx = col * stepPx + (row % 2) * (stepPx / 2);
          var cy = row * stepPx + stepPx / 2;
          var angle = (row + col) % 2 === 0 ? Math.PI / 4 : -Math.PI / 4;

          mCtx.save();
          mCtx.translate(cx, cy);
          mCtx.rotate(angle);
          mCtx.fillStyle = '#47505e';
          mCtx.fillRect(-7, -2.5, 14, 5);
          mCtx.restore();

          bCtx.save();
          bCtx.translate(cx, cy);
          bCtx.rotate(angle);
          bCtx.fillStyle = '#e8e8e8';
          bCtx.fillRect(-7, -2.5, 14, 5);
          bCtx.restore();
        }
      }

      mCtx.fillStyle = '#181c23';
      mCtx.fillRect(0, 254, 512, 4);
      mCtx.fillRect(254, 0, 4, 512);
      bCtx.fillStyle = '#202020';
      bCtx.fillRect(0, 254, 512, 4);
      bCtx.fillRect(254, 0, 4, 512);
    }

    var map = new THREE.CanvasTexture(mapCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(3, 2);

    var bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(3, 2);

    return { map: map, bumpMap: bumpMap };
  }

  function createAlternativaLogoTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    var tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    var loadedImg = null;

    var paint = function (brandImg) {
      var ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#14171f';
      ctx.fillRect(0, 0, 1024, 1024);

      ctx.strokeStyle = '#738296';
      ctx.lineWidth = 14;
      ctx.strokeRect(20, 20, 984, 984);

      ctx.fillStyle = '#f4f2ed';
      ctx.fillRect(44, 44, 936, 356);

      if (brandImg && brandImg.complete && brandImg.naturalWidth > 0) {
        ctx.drawImage(brandImg, 398, 72, 228, 228);
      } else {
        ctx.strokeStyle = BRAND_BLUE;
        ctx.lineWidth = 20;
        ctx.beginPath();
        ctx.moveTo(512, 92);
        ctx.lineTo(616, 280);
        ctx.lineTo(552, 280);
        ctx.lineTo(512, 204);
        ctx.lineTo(444, 280);
        ctx.lineTo(408, 280);
        ctx.closePath();
        ctx.stroke();
      }

      ctx.fillStyle = '#141414';
      ctx.font = '800 64px "IBM Plex Sans", -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('АЛЬТЕРНАТИВА', 512, 372);

      ctx.fillStyle = BRAND_BLUE;
      ctx.fillRect(44, 408, 936, 12);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 34px "IBM Plex Mono", ui-monospace, monospace';
      ctx.fillText('СИСТЕМА СНАБЖЕНИЯ И ЗАКУПОК', 512, 488);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 44px "IBM Plex Mono", ui-monospace, monospace';
      ctx.fillText('КАРГО-БОКС · ГОСТ 2.102', 512, 572);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(88, 616);
      ctx.lineTo(936, 616);
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      var barY = 660;
      var barH = 124;
      var barX = 144;
      var widths = [
        8, 16, 6, 24, 12, 8, 20, 8, 28, 12, 16, 8, 24, 8, 12, 20, 8, 16, 28, 12, 8, 20, 8, 16, 8,
        24, 12, 8, 20, 16, 8, 28, 12,
      ];
      for (var bi = 0; bi < widths.length; bi += 1) {
        ctx.fillRect(barX, barY, widths[bi], barH);
        barX += widths[bi] + 12;
        if (barX > 880) break;
      }

      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 36px "IBM Plex Mono", ui-monospace, monospace';
      ctx.fillText('ALTR-PROCUREMENT-2026', 512, 848);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 32px "IBM Plex Mono", ui-monospace, monospace';
      ctx.fillText('ПЛОМБА ПРОВЕРЕНА · ВЕРТИКАЛЬНО', 512, 928);

      tex.needsUpdate = true;
    };

    paint(null);

    if (typeof Image !== 'undefined' && typeof window !== 'undefined' && window.NovaLogo) {
      var img = new Image();
      img.onload = function () {
        if (state.disposed) return;
        loadedImg = img;
        paint(img);
        requestFrame();
      };
      img.onerror = function () {};
      img.src = window.NovaLogo;
    }

    return {
      tex: tex,
      repaint: function () {
        paint(loadedImg);
      },
    };
  }

  function createContactShadowTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    var ctx = canvas.getContext('2d');
    var grad = ctx.createRadialGradient(64, 64, 5, 64, 64, 63);
    grad.addColorStop(0, 'rgba(10, 10, 10, 0.58)');
    grad.addColorStop(0.55, 'rgba(10, 10, 10, 0.22)');
    grad.addColorStop(1, 'rgba(10, 10, 10, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function buildShared(renderer) {
    if (state.shared) return;
    var q = state.config;
    var maxAnisotropy = Math.min(q.aniso, renderer.capabilities.getMaxAnisotropy() || 1);
    var shadowTex = createContactShadowTexture();
    var pallet = buildIndustrialPalletGeometries();
    var crate = buildCargoCrateGeometries();
    var deckTextures = createIndustrialDeckTextures();
    var logoResult = createAlternativaLogoTexture();

    deckTextures.map.anisotropy = maxAnisotropy;
    deckTextures.bumpMap.anisotropy = maxAnisotropy;
    logoResult.tex.anisotropy = maxAnisotropy;
    if (!renderer.capabilities.isWebGL2) {
      logoResult.tex.minFilter = THREE.LinearFilter;
      logoResult.tex.generateMipmaps = false;
    }

    state.shared = {
      maxAnisotropy: maxAnisotropy,
      // Геометрии стального смарт-паллета
      palletChassisGeo: pallet.chassisGeo,
      palletDeckGeo: pallet.deckGeo,
      palletSteelGeo: pallet.steelTrimGeo,
      palletBrandGeo: pallet.brandRailGeo,
      // Геометрии открывающегося карго-бокса
      tubGeo: crate.tubGeo,
      lidGeo: crate.lidGeo,
      interiorFoamGeo: crate.interiorFoamGeo,
      interiorLidFoamGeo: crate.interiorLidFoamGeo,
      interiorCasesGeo: crate.interiorCasesGeo,
      tubHardwareGeo: crate.tubHardwareGeo,
      lidHardwareGeo: crate.lidHardwareGeo,
      tubStrapsGeo: crate.tubStrapsGeo,
      lidStrapsGeo: crate.lidStrapsGeo,
      logoGeo: new THREE.PlaneGeometry(0.76, 0.76),
      bezelGeo: new THREE.RoundedBoxGeometry(1.7, 1.08, 0.065, 3, 0.04),
      screenGeo: new THREE.PlaneGeometry(1.6, 1.0),
      screwGeo: new THREE.CylinderGeometry(0.013, 0.013, 0.012, 10),
      shadowPlaneGeo: (function () {
        var g = new THREE.PlaneGeometry(3.6, 2.7);
        g.rotateX(-Math.PI / 2);
        return g;
      })(),
      // Текстуры
      deckTex: deckTextures.map,
      deckBumpTex: deckTextures.bumpMap,
      logoTex: logoResult.tex,
      repaintLogoTex: logoResult.repaint,
      shadowTex: shadowTex,
      // Материалы паллета и фурнитуры (калиброваны под свет гитхаба без пересветов)
      palletChassisMat: new THREE.MeshStandardMaterial({
        color: 0x1e222a,
        roughness: 0.48,
        metalness: 0.68,
        envMapIntensity: 0.55,
      }),
      palletDeckMat: new THREE.MeshStandardMaterial({
        map: deckTextures.map,
        bumpMap: deckTextures.bumpMap,
        bumpScale: 0.015,
        color: 0xffffff,
        roughness: 0.42,
        metalness: 0.7,
        envMapIntensity: 0.65,
      }),
      palletBrandMat: new THREE.MeshStandardMaterial({
        color: new THREE.Color(BRAND_BLUE),
        roughness: 0.44,
        metalness: 0.25,
        envMapIntensity: 0.45,
      }),
      hardwareMat: new THREE.MeshStandardMaterial({
        color: 0x8c96a6,
        roughness: 0.34,
        metalness: 0.78,
        envMapIntensity: 0.78,
      }),
      strapMat: new THREE.MeshStandardMaterial({
        color: 0x181a20,
        roughness: 0.88,
        metalness: 0.05,
        envMapIntensity: 0.22,
      }),
      foamMat: new THREE.MeshStandardMaterial({
        color: 0x171a22,
        roughness: 0.92,
        metalness: 0.04,
        envMapIntensity: 0.14,
      }),
      casesMat: new THREE.MeshStandardMaterial({
        color: 0x2f3a4d,
        roughness: 0.44,
        metalness: 0.26,
        envMapIntensity: 0.42,
      }),
      logoMat: new THREE.MeshStandardMaterial({
        map: logoResult.tex,
        roughness: 0.44,
        metalness: 0.18,
        envMapIntensity: 0.38,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      bezelMat: new THREE.MeshStandardMaterial({
        color: 0x141519,
        roughness: 0.44,
        metalness: 0.34,
        envMapIntensity: 0.5,
      }),
      screwMat: new THREE.MeshStandardMaterial({
        color: 0x2a2c31,
        roughness: 0.3,
        metalness: 0.8,
        envMapIntensity: 0.5,
      }),
      shadowMat: new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      }),
    };
  }

  function requestSignature(item) {
    var fields = typeof actualFields === 'object' && actualFields ? actualFields : {};
    var invoiceInfo =
      typeof getFileInfo === 'function' ? getFileInfo(item, fields.fileInvoice) : null;
    var meta =
      typeof window !== 'undefined' &&
      window.NovaData &&
      typeof window.NovaData.getNovaStageMeta === 'function'
        ? window.NovaData.getNovaStageMeta(item)
        : null;
    var total = typeof calculateTotalAmount === 'function' ? calculateTotalAmount(item) : 0;
    return JSON.stringify([
      item.id,
      item.stageId,
      total,
      item[fields.section],
      item[fields.direction],
      typeof displayValue === 'function' ? displayValue(item, fields.section, 'enum') : '',
      typeof displayValue === 'function' ? displayValue(item, fields.direction, 'enum') : '',
      item[fields.deadlineZakup],
      item[fields.shortDesc],
      item[fields.amountProduct],
      item[fields.amountDelivery],
      item[fields.fileInvoice],
      item.title,
      invoiceInfo ? invoiceInfo.name : '',
      item[fields.dept],
      item[fields.manager],
      item[fields.creator],
      item.createdBy,
      typeof departmentForScreen === 'function' ? departmentForScreen(item) : '',
      meta ? [meta.code, meta.label, meta.shortName, meta.color, meta.text] : null,
    ]);
  }

  function syncCassettes() {
    var next = Object.create(null);
    state.entries.forEach(function (entry) {
      next[entry.id] = true;
    });

    state.cassetteMap.forEach(function (cassette, id) {
      if (next[id]) return;
      state.scene.remove(cassette.group);
      if (cassette.shadow) state.scene.remove(cassette.shadow);
      var shared = state.shared || {};
      var sharedGeos = Object.keys(shared)
        .map(function (k) {
          return shared[k];
        })
        .filter(function (v) {
          return v && v.isBufferGeometry;
        });
      var sharedMats = Object.keys(shared)
        .map(function (k) {
          return shared[k];
        })
        .filter(function (v) {
          return v && v.isMaterial;
        });
      cassette.group.traverse(function (child) {
        if (child.geometry && sharedGeos.indexOf(child.geometry) === -1) {
          child.geometry.dispose();
        }
        if (child.material && sharedMats.indexOf(child.material) === -1) {
          if (child.material.map) child.material.map.dispose();
          child.material.dispose();
        }
      });
      state.cassetteMap.delete(id);
    });

    state.entries.forEach(function (entry) {
      var item = entry.item;
      var signature = requestSignature(item);
      var cassette = state.cassetteMap.get(entry.id);
      if (!cassette) {
        cassette = createCassette(entry.id, item);
        state.cassetteMap.set(entry.id, cassette);
        state.scene.add(cassette.group);
        if (cassette.shadow) state.scene.add(cassette.shadow);
      } else if (cassette.signature !== signature) {
        cassette.signature = signature;
        updateScreen(cassette, item, screenIntentFor(cassette.id));
      }
    });

    state.cassetteList = [];
    state.cassetteMap.forEach(function (c) {
      state.cassetteList.push(c.group);
    });
  }

  function createCassette(id, item) {
    var s = state.shared;
    var q = state.config;
    var group = new THREE.Group();
    group.userData.requestId = id;
    // Появится в кадре только когда tick поставит её в слот, без полёта из центра.
    group.visible = false;
    var front = CRATE_D / 2; // 0.67

    // Единый фирменный тёмно-синий цвет бокса #003594 (непрозрачный, без заливки цветом стадии)
    var bodyMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(BRAND_BLUE),
      roughness: 0.48,
      metalness: 0.22,
      envMapIntensity: 0.52,
    });

    var addMesh = function (geo, mat, parent, cast) {
      var mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = cast !== false && q.shadows;
      mesh.receiveShadow = q.shadows;
      mesh.userData.requestId = id;
      (parent || group).add(mesh);
      return mesh;
    };

    // 1. Полый нижний карго-бокс, EVA-ложемент, 3 модульных кейса, стяжки и фурнитура
    addMesh(s.tubGeo, bodyMat, group);
    var interiorFoam = addMesh(s.interiorFoamGeo, s.foamMat, group, false);
    var interiorCases = addMesh(s.interiorCasesGeo, s.casesMat, group, false);
    interiorFoam.visible = false;
    interiorCases.visible = false;
    addMesh(s.tubStrapsGeo, s.strapMat, group);
    addMesh(s.tubHardwareGeo, s.hardwareMat, group);

    // 2. Откидная верхняя крышка на задней петлевой оси
    var lidPivot = new THREE.Group();
    lidPivot.position.set(0, CRATE_TUB_TOP_Y, LID_HINGE_Z);
    lidPivot.userData.requestId = id;
    addMesh(s.lidGeo, bodyMat, lidPivot);
    var interiorLidFoam = addMesh(s.interiorLidFoamGeo, s.foamMat, lidPivot, false);
    interiorLidFoam.visible = false;
    addMesh(s.lidStrapsGeo, s.strapMat, lidPivot);
    addMesh(s.lidHardwareGeo, s.hardwareMat, lidPivot);
    group.add(lidPivot);

    // 3. Три индустриальных шильда «Альтернатива» на правой, левой и задней стенках бокса
    var logoR = new THREE.Mesh(s.logoGeo, s.logoMat);
    logoR.position.set(CRATE_W / 2 + 0.004, CRATE_CENTER_Y, 0);
    logoR.rotation.y = Math.PI / 2;
    logoR.userData.requestId = id;
    group.add(logoR);

    var logoL = new THREE.Mesh(s.logoGeo, s.logoMat);
    logoL.position.set(-(CRATE_W / 2 + 0.004), CRATE_CENTER_Y, 0);
    logoL.rotation.y = -Math.PI / 2;
    logoL.userData.requestId = id;
    group.add(logoL);

    var logoB = new THREE.Mesh(s.logoGeo, s.logoMat);
    logoB.position.set(0, CRATE_CENTER_Y, -(CRATE_D / 2 + 0.004));
    logoB.rotation.y = Math.PI;
    logoB.userData.requestId = id;
    group.add(logoB);

    // 4. Фронтальная OLED-рамка и цифровой экран электронной накладной
    var bezel = new THREE.Mesh(s.bezelGeo, s.bezelMat);
    bezel.position.set(0, SCREEN_CENTER_Y, front + 0.038);
    bezel.userData.requestId = id;
    group.add(bezel);

    if (q.screws) {
      [-1, 1].forEach(function (sx) {
        [-1, 1].forEach(function (sy) {
          var screw = new THREE.Mesh(s.screwGeo, s.screwMat);
          screw.rotation.x = Math.PI / 2;
          screw.position.set(sx * 0.82, SCREEN_CENTER_Y + sy * 0.52, front + 0.068);
          group.add(screw);
        });
      });
    }

    var screenCanvas = document.createElement('canvas');
    screenCanvas.width = q.screenW;
    screenCanvas.height = Math.round((q.screenW * SCREEN_H) / SCREEN_W);
    drawScreenCanvas(screenCanvas, item, '');
    var screenTex = new THREE.CanvasTexture(screenCanvas);
    screenTex.colorSpace = THREE.SRGBColorSpace;
    screenTex.anisotropy = s.maxAnisotropy;
    var canMipmap = state.renderer && state.renderer.capabilities.isWebGL2;
    screenTex.minFilter = canMipmap ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    screenTex.magFilter = THREE.LinearFilter;
    screenTex.generateMipmaps = canMipmap;
    screenTex.needsUpdate = true;

    var screenMat = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false });
    var screen = new THREE.Mesh(s.screenGeo, screenMat);
    screen.position.set(0, SCREEN_CENTER_Y, front + 0.072);
    screen.userData.requestId = id;
    group.add(screen);

    var shadow = new THREE.Mesh(s.shadowPlaneGeo, s.shadowMat);
    shadow.position.set(0, PALLET_BASE_Y * HERO_SCALE - 0.004, 0);
    shadow.raycast = function () {};

    return {
      id: id,
      group: group,
      shadow: shadow,
      lidPivot: lidPivot,
      interiorFoam: interiorFoam,
      interiorCases: interiorCases,
      interiorLidFoam: interiorLidFoam,
      bodyMat: bodyMat,
      screenMat: screenMat,
      screenTex: screenTex,
      screenCanvas: screenCanvas,
      targetColor: new THREE.Color(BRAND_BLUE),
      dimColor: new THREE.Color(BRAND_BLUE).multiplyScalar(0.76),
      signature: requestSignature(item),
      currentX: 0,
      currentY: 0,
      currentZ: 0,
      currentScale: 1,
      currentRotY: 0,
    };
  }

  function screenMirrorTextFor(item) {
    if (!item) return '';
    var meta = window.NovaData
      ? window.NovaData.getNovaStageMeta(item)
      : { code: '', label: 'Стадия', shortName: '' };
    var parts = ['Закупка №' + String(item.id)];
    var stageText = [meta.code, meta.shortName || meta.label].filter(Boolean).join(' · ');
    if (stageText) parts.push(stageText);

    var sc = typeof window !== 'undefined' ? window.SupplierComparison : null;
    var field =
      typeof actualFields !== 'undefined' && actualFields ? actualFields.supplierComparison : '';
    if (sc && sc.readSupplierComparison && field && item[field]) {
      var raw = sc.normalizeCrmValue ? sc.normalizeCrmValue(item[field]) : item[field];
      var parsed = sc.readSupplierComparison(raw);
      var comparison = parsed && parsed.ok ? parsed.value : null;
      var groups = comparison && Array.isArray(comparison.items) ? comparison.items : [];
      if (groups.length) {
        var invalidPrices = 0;
        var sumMinimum = 0;
        var hasMinimum = false;
        var selectedCount = 0;
        var overpay = 0;
        var selections = Array.isArray(comparison.selectedOffers) ? comparison.selectedOffers : [];
        groups.forEach(function (group) {
          var offers = Array.isArray(group && group.offers) ? group.offers : [];
          var groupMin = null;
          offers.forEach(function (offer) {
            var price = sc.parseComparisonAmount ? sc.parseComparisonAmount(offer.price) : null;
            if (price === null || !Number.isFinite(price) || price < 0) invalidPrices += 1;
            var total = sc.offerTotal ? sc.offerTotal(offer) : null;
            if (total !== null && Number.isFinite(total) && (groupMin === null || total < groupMin))
              groupMin = total;
          });
          if (groupMin !== null) {
            hasMinimum = true;
            sumMinimum += groupMin;
          }
          var selection = selections.find(function (entry) {
            return Number(entry.sourceIndex) === Number(group.sourceIndex);
          });
          if (selection) {
            var chosen = offers.find(function (offer) {
              return String(offer.id) === String(selection.offerId);
            });
            var chosenTotal = chosen && sc.offerTotal ? sc.offerTotal(chosen) : null;
            if (chosenTotal !== null && Number.isFinite(chosenTotal)) {
              selectedCount += 1;
              if (groupMin !== null) overpay += Math.max(0, chosenTotal - groupMin);
            }
          }
        });
        if (selectedCount > 0) {
          parts.push(overpay > 0.01 ? 'Переплата к минимуму: ' + money(overpay) : 'Выбран минимум');
        } else if (hasMinimum) {
          parts.push('Минимум: ' + money(sumMinimum));
        }
        if (invalidPrices > 0) parts.push('Некорректных цен: ' + invalidPrices);
      }
    }
    return parts.join('. ') + '.';
  }

  function queueScreenMirror(text) {
    if (!text || !state.screenMirrorEl) return;
    if (text === state.screenMirrorText) return;
    clearTimeout(state.screenMirrorTimer);
    state.screenMirrorTimer = setTimeout(function () {
      state.screenMirrorTimer = null;
      if (state.disposed || !state.screenMirrorEl) return;
      if (text === state.screenMirrorText) return;
      state.screenMirrorText = text;
      state.screenMirrorEl.textContent = text;
    }, 300);
  }

  function updateScreen(cassette, item, intentKey) {
    drawScreenCanvas(cassette.screenCanvas, item, intentKey);
    cassette.screenTex.needsUpdate = true;
    if (cassette.id === activeId()) queueScreenMirror(screenMirrorTextFor(item));
  }

  function setScreenIntent(intentKey) {
    if (intentKey === state.intentKey) return;
    state.intentKey = intentKey;
    var active = activeSlide();
    if (!active || !state.cassetteMap) return;
    var id = String(active.dataset.id);
    var cassette = state.cassetteMap.get(id);
    var item = state.itemMap ? state.itemMap[id] : null;
    if (!cassette || !item) return;
    updateScreen(cassette, item, intentKey);
  }

  // ── Оверлеи ────────────────────────────────────────────

  // ── Пагинация 3D-вида ────────────────────────────────────

  function stagePagerInfo(activeIndex, total) {
    var count = Math.max(0, Math.floor(Number(total) || 0));
    var index = Math.floor(Number(activeIndex) || 0);
    var current = 0;
    if (count > 0 && index >= 0) current = Math.min(count, index + 1);
    return {
      text: String(current).padStart(2, '0') + ' / ' + String(count).padStart(2, '0'),
      current: current,
      total: count,
      disabled: count <= 1,
      hidden: count <= 1,
    };
  }

  function bindStagePager(pager) {
    if (!pager || pager._novaPagerBound) return;
    pager._novaPagerBound = true;
    if (state.pagerPrevEl) {
      listen(state.pagerPrevEl, 'click', function () {
        step(-1);
      });
    }
    if (state.pagerNextEl) {
      listen(state.pagerNextEl, 'click', function () {
        step(1);
      });
    }
  }

  function ensureStagePager() {
    if (state.disposed || typeof document === 'undefined') return null;
    var topEl = document.querySelector('.stage-viewport__top');
    if (!topEl) return null;
    var existing = topEl.querySelector('#nova-stage-pager');
    if (existing && state.pagerEl === existing && state.pagerStatusEl) return existing;
    if (existing) {
      var prevBtn = existing.querySelector('.stage-pager__btn--prev');
      var nextBtn = existing.querySelector('.stage-pager__btn--next');
      var existingStatus = existing.querySelector('.stage-pager__status');
      if (prevBtn && nextBtn && existingStatus) {
        state.pagerEl = existing;
        state.pagerPrevEl = prevBtn;
        state.pagerNextEl = nextBtn;
        state.pagerStatusEl = existingStatus;
        bindStagePager(existing);
        return existing;
      }
      if (existing.parentNode) existing.parentNode.removeChild(existing);
    }
    var nav = document.createElement('nav');
    nav.className = 'stage-pager';
    nav.id = 'nova-stage-pager';
    nav.setAttribute('aria-label', 'Пагинация закупок');
    var prev = document.createElement('button');
    prev.type = 'button';
    prev.className = 'stage-pager__btn stage-pager__btn--prev';
    prev.setAttribute('aria-label', 'Предыдущая закупка');
    prev.textContent = '‹';
    var status = document.createElement('span');
    status.className = 'stage-pager__status';
    status.id = 'nova-stage-pager-status';
    status.setAttribute('aria-live', 'polite');
    status.textContent = '00 / 00';
    var next = document.createElement('button');
    next.type = 'button';
    next.className = 'stage-pager__btn stage-pager__btn--next';
    next.setAttribute('aria-label', 'Следующая закупка');
    next.textContent = '›';
    nav.appendChild(prev);
    nav.appendChild(status);
    nav.appendChild(next);
    var hintEl = topEl.querySelector('#nova-stage-hint');
    if (hintEl) topEl.insertBefore(nav, hintEl);
    else topEl.appendChild(nav);
    state.pagerEl = nav;
    state.pagerPrevEl = prev;
    state.pagerNextEl = next;
    state.pagerStatusEl = status;
    bindStagePager(nav);
    return nav;
  }

  function updateStagePager() {
    var pager = ensureStagePager();
    if (!pager) return;
    var list = slides();
    var active = activeSlide();
    var info = stagePagerInfo(active ? list.indexOf(active) : -1, list.length);
    pager.hidden = info.hidden;
    if (state.pagerPrevEl) state.pagerPrevEl.disabled = info.disabled;
    if (state.pagerNextEl) state.pagerNextEl.disabled = info.disabled;
    if (info.text !== state.pagerText) {
      state.pagerText = info.text;
      if (state.pagerStatusEl) state.pagerStatusEl.textContent = info.text;
    }
  }

  function updateStageMeta() {
    updateStagePager();
    var active = activeSlide();
    var indexEl = document.getElementById('nova-stage-index');
    var hintEl = document.getElementById('nova-stage-hint');
    if (!indexEl) return;
    if (!active) {
      indexEl.textContent = '00 / 00';
      clearTimeout(state.hintTimer);
      state.lastStageCode = null;
      if (hintEl) hintEl.textContent = 'Нажмите на контейнер для деталей';
      return;
    }
    var list = slides();
    var idx = Math.max(0, list.indexOf(active));
    var item = state.itemMap ? state.itemMap[String(active.dataset.id)] : null;
    var meta = item ? window.NovaData.getNovaStageMeta(item) : { code: 'ST-01', label: 'Стадия' };
    indexEl.textContent =
      String(idx + 1).padStart(2, '0') +
      ' / ' +
      String(list.length).padStart(2, '0') +
      ' · ' +
      meta.label;
    if (hintEl && meta.code !== state.lastStageCode) {
      state.lastStageCode = meta.code;
      hintEl.textContent = meta.label;
      clearTimeout(state.hintTimer);
      state.hintTimer = setTimeout(function () {
        hintEl.textContent = 'Нажмите на контейнер для деталей';
      }, 2600);
    }
  }

  function intentFor(btn) {
    var dock = btn.getAttribute('data-dock');
    if (dock === 'invoice') return 'invoice';
    if (dock === 'spin') return 'spin';
    if (dock === 'details') return 'details';
    var label = (
      btn.textContent ||
      btn.getAttribute('title') ||
      btn.getAttribute('aria-label') ||
      ''
    ).trim();
    if (!label) return '';
    var tone = 'info';
    if (
      btn.classList.contains('action-dock__btn--approve') ||
      /оплат|соглас|утверд|одобр|выбрат/i.test(label)
    )
      tone = 'approve';
    else if (
      btn.classList.contains('action-dock__btn--rework') ||
      /доработ|коррект|исправ/i.test(label)
    )
      tone = 'rework';
    else if (
      btn.classList.contains('action-dock__btn--danger') ||
      /откл|отказ|отмен|удал/i.test(label)
    )
      tone = 'reject';
    else if (
      btn.classList.contains('action-dock__btn--stage') ||
      /загруз|заполн|подтверд|в работу/i.test(label)
    )
      tone = 'stage';
    return 'custom:' + tone + ':' + label;
  }

  function pickDockActions(actions) {
    var findType = function (type) {
      return actions.find(function (b) {
        return b.classList && b.classList.contains('purchase-card__action--' + type);
      });
    };
    var question = findType('question') || findType('warning');
    var reject = findType('reject') || findType('danger');
    var isUtility = function (b) {
      return (
        b === question ||
        b === reject ||
        isSupplierCompareAction(b) ||
        (b.classList &&
          (b.classList.contains('delete') ||
            b.classList.contains('purchase-card__action--download') ||
            b.classList.contains('purchase-card__details-btn')))
      );
    };
    var main =
      findType('approve') ||
      findType('primary') ||
      actions.find(function (b) {
        return !isUtility(b);
      });
    return { main: main || null, question: question || null, reject: reject || null };
  }

  function isSupplierCompareAction(btn) {
    if (!btn || !btn.getAttribute) return false;
    var oc = String(btn.getAttribute('onclick') || '');
    if (oc.indexOf('openSupplierComparison(') === -1) return false;
    if (oc.indexOf('openSupplierComparisonView(') !== -1) return false;
    if (oc.indexOf('openSupplierComparisonSelection(') !== -1) return false;
    return true;
  }

  function pickCompareAction(actions, main) {
    return (
      (actions || []).find(function (b) {
        return b && b !== main && !b.disabled && isSupplierCompareAction(b);
      }) || null
    );
  }

  function pickInvoiceAction(actions) {
    return (
      (actions || []).find(function (b) {
        return b && b.classList && b.classList.contains('purchase-card__action--download');
      }) || null
    );
  }

  function effectiveIntent() {
    if (state.focusEl && state.focusEl.isConnected) return intentFor(state.focusEl);
    if (state.hoverEl && state.hoverEl.isConnected) return intentFor(state.hoverEl);
    return '';
  }

  function renderDock() {
    var dock = document.getElementById('nova-dock');
    var active = activeSlide();
    if (!dock) return;
    if (!active) {
      state.intentKey = '';
      state.hoverEl = null;
      state.focusEl = null;
      dock.innerHTML = '<span class="action-dock__empty">Нет закупок для действий</span>';
      dock.style.removeProperty('--stage-color');
      dock.style.removeProperty('--stage-text');
      return;
    }
    var focused = null;
    var focusedEl = document.activeElement;
    if (focusedEl && focusedEl !== dock && dock.contains(focusedEl)) {
      focused = focusedEl.hasAttribute('data-admin')
        ? { admin: focusedEl.getAttribute('data-admin') }
        : { dock: focusedEl.getAttribute('data-dock') };
    }
    var id = active.dataset.id;
    var activeItem = state.itemMap ? state.itemMap[String(active.dataset.id)] : null;
    if (activeItem && window.NovaData) {
      var activeMeta = window.NovaData.getNovaStageMeta(activeItem);
      dock.style.setProperty('--stage-color', activeMeta.color);
      dock.style.setProperty('--stage-text', activeMeta.text);
    }
    var card = active.querySelector('.purchase-card') || active;
    var primaryActions = Array.prototype.slice.call(
      card.querySelectorAll('.purchase-card__actions-main button, .purchase-card__actions-main a'),
    );
    var adminActions = Array.prototype.slice.call(
      card.querySelectorAll(
        '.purchase-card__actions-admin .action-icon-btn:not(.row-menu__trigger)',
      ),
    );
    var actions = primaryActions.filter(function (b) {
      return !b.disabled;
    });
    var picked = pickDockActions(actions);
    var main = picked.main;
    var question = picked.question;
    var reject = picked.reject;
    var compare = pickCompareAction(actions, main);
    var invoice = pickInvoiceAction(actions);
    var invoiceLink = active.querySelector('.nova-card__invoice, .purchase-card__link');
    var iconFor = function (kind, label) {
      if (kind === 'question') return 'rotate-ccw';
      if (kind === 'reject') return 'x';
      if (kind === 'invoice') return 'download';
      var t = String(label || '').toLowerCase();
      if (/соглас|утверд|одобр/i.test(t)) return 'check';
      if (/загруз|прикреп|файл/i.test(t)) return 'upload';
      if (/оплат|счёт|счет/i.test(t)) return 'credit-card';
      if (/достав/i.test(t)) return 'truck';
      if (/подтверд/i.test(t)) return 'package-check';
      if (/отчет|отчёт|провер/i.test(t)) return 'file-check';
      if (/заполн|исправ/i.test(t)) return 'edit';
      return 'arrow-right';
    };

    var mainButtons = [];
    if (main) {
      var kind = main.getAttribute('data-action') || 'main';
      var label = String(
        main.textContent ||
          main.getAttribute('title') ||
          main.getAttribute('aria-label') ||
          'Далее',
      ).trim();
      var tone = /оплат|соглас|утверд|одобр|выбрат/i.test(label)
        ? 'approve'
        : /доработ|коррект|исправ/i.test(label) ||
            main.classList.contains('purchase-card__action--warning') ||
            main.classList.contains('purchase-card__btn--rework')
          ? 'rework'
          : /откл|отказ|отмен|удал/i.test(label)
            ? 'reject'
            : /заполн|загруз/i.test(label)
              ? 'warning'
              : /подтверд/i.test(label) || main.classList.contains('purchase-card__btn--stage')
                ? 'stage'
                : 'info';
      var kindClass =
        tone === 'approve'
          ? ' action-dock__btn--approve'
          : tone === 'rework'
            ? ' action-dock__btn--rework'
            : tone === 'reject'
              ? ' action-dock__btn--danger'
              : tone === 'warning'
                ? ' action-dock__btn--warning'
                : tone === 'stage'
                  ? ' action-dock__btn--stage'
                  : ' action-dock__btn--info';
      var iconClass = 'action-dock__icon' + (tone ? ' action-dock__icon--' + tone : '');
      mainButtons.push(
        '<button class="action-dock__btn' +
          kindClass +
          '" type="button" data-dock="main">' +
          window.NovaIcons.icon(iconFor(kind, label), 14, iconClass) +
          escapeHtml(label) +
          '</button>',
      );
    }
    if (compare) {
      mainButtons.push(
        '<button class="action-dock__btn action-dock__btn--info" type="button" data-dock="compare">' +
          window.NovaIcons.icon('arrow-down-up', 14, 'action-dock__icon') +
          'Сравнить</button>',
      );
    }
    if (question) {
      mainButtons.push(
        '<button class="action-dock__btn action-dock__btn--rework" type="button" data-dock="question">' +
          window.NovaIcons.icon('rotate-ccw', 14, 'action-dock__icon action-dock__icon--rework') +
          'Доработка</button>',
      );
    }
    if (reject) {
      mainButtons.push(
        '<button class="action-dock__btn action-dock__btn--danger" type="button" data-dock="reject">' +
          window.NovaIcons.icon('x', 14, 'action-dock__icon action-dock__icon--reject') +
          'Отказ</button>',
      );
    }

    var adminButtons = [];
    adminActions.forEach(function (b, i) {
      var adminLabel = b.getAttribute('aria-label') || b.title || 'Действие';
      var isDelete = b.classList && b.classList.contains('delete');
      adminButtons.push(
        '<button class="action-dock__btn action-dock__btn--icon' +
          (isDelete ? ' action-dock__btn--danger' : '') +
          '" type="button" data-admin="' +
          i +
          '" title="' +
          escapeHtml(adminLabel) +
          '" aria-label="' +
          escapeHtml(adminLabel) +
          '"' +
          (b.disabled ? ' disabled aria-disabled="true"' : '') +
          '>' +
          b.innerHTML +
          '</button>',
      );
    });
    var adminMenuHtml = adminButtons.length
      ? '<div class="action-dock__admin"><div class="row-menu"><button type="button" class="action-dock__btn action-dock__btn--icon row-menu__trigger" aria-haspopup="menu" aria-expanded="false" aria-label="Дополнительные действия" title="Дополнительные действия" onclick="event.stopPropagation()"><svg viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg></button><div class="row-menu__list action-dock__menu-list" role="menu" hidden>' +
        adminButtons.join('') +
        '</div></div></div>'
      : '';
    var utilityButtons = [];
    if (invoice || invoiceLink) {
      utilityButtons.push(
        '<button class="action-dock__btn" type="button" data-dock="invoice">' +
          window.NovaIcons.icon('download', 14) +
          'Счёт</button>',
      );
    }
    utilityButtons.push(
      '<button class="action-dock__btn" type="button" data-dock="details">' +
        window.NovaIcons.icon('panel-right', 14) +
        'Детали</button>',
    );

    dock.innerHTML =
      '<div class="action-dock__main">' +
      (mainButtons.join('') || '<span class="action-dock__empty">Нет действий</span>') +
      '</div><div class="action-dock__right">' +
      '<div class="action-dock__divider" aria-hidden="true"></div>' +
      '<div class="action-dock__utility">' +
      utilityButtons.join('') +
      '</div>' +
      adminMenuHtml +
      '</div>';

    dock.querySelectorAll('[data-dock]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.getAttribute('data-dock');
        if (kind === 'spin') {
          spinActive();
          return;
        }
        if (kind === 'details') {
          if (typeof openViewModal === 'function') openViewModal(id);
          return;
        }
        var target = null;
        if (kind === 'main') target = main;
        else if (kind === 'question') target = question;
        else if (kind === 'reject') target = reject;
        else if (kind === 'compare') target = compare;
        else if (kind === 'invoice') target = invoice;
        if (target) target.click();
        else if (kind === 'invoice' && invoiceLink && invoiceLink.href) {
          window.open(invoiceLink.href, '_blank', 'noopener');
        }
      });
    });
    dock.querySelectorAll('[data-admin]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = adminActions[Number(btn.getAttribute('data-admin'))];
        if (!target || target.disabled) return;
        target.click();
      });
    });

    dock.querySelectorAll('.action-dock__btn').forEach(function (btn) {
      btn.addEventListener('pointerenter', function () {
        state.hoverEl = btn;
        setScreenIntent(effectiveIntent());
      });
      btn.addEventListener('pointerleave', function () {
        if (state.hoverEl === btn) state.hoverEl = null;
        setScreenIntent(effectiveIntent());
      });
      btn.addEventListener('focus', function () {
        state.focusEl = btn;
        setScreenIntent(effectiveIntent());
      });
      btn.addEventListener('blur', function () {
        if (state.focusEl === btn) state.focusEl = null;
        setScreenIntent(effectiveIntent());
      });
    });

    if (focused) {
      var selector =
        focused.admin !== undefined
          ? '[data-admin="' + focused.admin + '"]'
          : '[data-dock="' + focused.dock + '"]';
      var nextFocus = dock.querySelector(selector);
      if (nextFocus) nextFocus.focus();
    }
  }

  function spinActive() {
    if (state.reducedMotion) return;
    state.spinVelocity = Math.PI * 2;
    requestFrame();
  }

  // ── Камера / размеры ──────────────────────────────────

  function resize() {
    if (!state.renderer) return;
    var mount = state.viewportEl;
    if (!mount) return;
    var w = mount.clientWidth;
    var h = mount.clientHeight;
    if (w <= 0 || h <= 0) return;
    state.width = w;
    state.height = h;
    state.camera.aspect = w / h;
    state.camera.position.z = computeCameraZ(w, h);
    state.camera.updateProjectionMatrix();

    var q = state.config;
    var maxRatio = Math.min(window.devicePixelRatio || 1, q.pixelRatio);
    var ratio = computePixelRatio(w, h, state.software, q.shadows, maxRatio);
    state.renderer.setPixelRatio(ratio);

    state.renderer.setSize(w, h, false);
    requestFrame();
  }

  function computeCameraZ(w, h) {
    var aspect = Math.max(0.55, w / Math.max(1, h));
    var baseZ = 6.76;
    if (aspect < 1.35) return baseZ * Math.min(1.65, 1.35 / aspect);
    return baseZ;
  }

  // ── Ввод ──────────────────────────────────────────────

  function onPointerMove(event) {
    var canvas = state.domEl;
    if (!canvas) return;
    if (state.activePointerId !== null && event.pointerId !== state.activePointerId) return;
    requestFrame();
    var rect = canvas.getBoundingClientRect();
    var nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    var ny = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    state.pointer.x = Math.max(-1, Math.min(1, nx));
    state.pointer.y = Math.max(-1, Math.min(1, ny));

    if (state.isDragging) {
      var dx = event.clientX - state.dragStartX;
      var dy = event.clientY - state.dragStartY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) state.dragMoved = true;
      state.userDragYaw = state.dragRotY + dx * 0.008;
      state.userDragPitch = Math.max(-0.36, Math.min(0.36, state.dragRotX + dy * 0.005));
    } else {
      var now = performance.now();
      if (now - state.lastHoverCheck > 45) {
        state.lastHoverCheck = now;
        _vec2.set(nx, ny);
        state.raycaster.setFromCamera(_vec2, state.camera);
        var hits = state.raycaster.intersectObjects(state.raycastList, true);
        canvas.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
      }
    }
  }

  function onPointerDown(event) {
    if (event.button !== 0 || state.activePointerId !== null) return;
    var canvas = state.domEl;
    state.activePointerId = event.pointerId;
    if (canvas && canvas.setPointerCapture && event.pointerId !== undefined) {
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (e) {
        /* noop */
      }
    }
    state.isDragging = true;
    state.dragMoved = false;
    state.dragStartX = event.clientX;
    state.dragStartY = event.clientY;
    state.dragRotY = state.userDragYaw;
    state.dragRotX = state.userDragPitch;
    requestFrame();
  }

  function onPointerUp(event) {
    if (state.activePointerId !== null && event.pointerId !== state.activePointerId) return;
    state.activePointerId = null;
    if (!state.isDragging) return;
    state.isDragging = false;
    if (state.dragMoved) return;
    var canvas = state.domEl;
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      return;
    _vec2.set(
      Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1)),
      Math.max(-1, Math.min(1, -((event.clientY - rect.top) / rect.height) * 2 + 1)),
    );
    state.raycaster.setFromCamera(_vec2, state.camera);
    var hits = state.raycaster.intersectObjects(state.raycastList, true);
    if (!hits.length) return;
    var obj = hits[0].object;
    while (obj && !obj.userData.requestId) obj = obj.parent;
    if (!obj) return;
    var clickedId = obj.userData.requestId;
    state.userDragYaw = 0;
    state.userDragPitch = 0;
    activateSlide(clickedId);
    if (typeof openViewModal === 'function') openViewModal(clickedId);
  }

  function onPointerCancel(event) {
    if (state.activePointerId !== null && event.pointerId !== state.activePointerId) return;
    state.activePointerId = null;
    state.isDragging = false;
    state.dragMoved = false;
  }

  function onKeyDown(event) {
    if (event.defaultPrevented) return;
    var tag = String((event.target && event.target.tagName) || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    var viewOpen = document.getElementById('modal-view');
    if (viewOpen && viewOpen.style.display === 'flex') {
      if (event.key === 'ArrowLeft' && window.viewShiftPurchase) window.viewShiftPurchase(-1);
      if (event.key === 'ArrowRight' && window.viewShiftPurchase) window.viewShiftPurchase(1);
      return;
    }
    if (document.body.classList.contains('nova-table-view')) return;
    var target = event.target;
    if (target && target.closest && target.closest('#nova-dock')) return;
    if (document.body.classList.contains('modal-open')) return;
    if (event.key === 'ArrowLeft') step(-1);
    if (event.key === 'ArrowRight') step(1);
  }

  var _lastWheelAt = 0;

  function onWheel(event) {
    if (document.body.classList.contains('nova-2d-view')) return;
    if (document.body.classList.contains('nova-table-view')) return;
    if (document.body.classList.contains('modal-open')) return;
    var delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (Math.abs(delta) < 1) return;
    event.preventDefault();
    var now = Date.now();
    if (now - _lastWheelAt < 260) return;
    _lastWheelAt = now;
    step(delta > 0 ? 1 : -1);
  }

  function bindPointer(canvas) {
    listen(canvas, 'pointermove', onPointerMove);
    listen(canvas, 'pointerdown', onPointerDown);
    listen(window, 'pointerup', onPointerUp);
    listen(canvas, 'pointercancel', onPointerCancel);
    listen(canvas, 'wheel', onWheel, { passive: false });
    listen(document, 'keydown', onKeyDown);
    listen(canvas, 'webglcontextlost', function (e) {
      e.preventDefault();
      pause();
    });
    listen(canvas, 'webglcontextrestored', function () {
      if (state.cassetteMap) {
        state.cassetteMap.forEach(function (c) {
          c.screenTex.needsUpdate = true;
        });
      }
      if (state.shared) {
        if (state.shared.deckTex) state.shared.deckTex.needsUpdate = true;
        if (state.shared.deckBumpTex) state.shared.deckBumpTex.needsUpdate = true;
        if (state.shared.logoTex) state.shared.logoTex.needsUpdate = true;
      }
      resume();
    });
    listen(canvas, 'pointerleave', function () {
      state.pointer.x = 0;
      state.pointer.y = 0;
    });
  }

  // ── Анимация ─────────────────────────────────────────

  function afterDraw(cb) {
    var gl = state.renderer.getContext();
    if (!gl || !gl.fenceSync) {
      state.timeoutId = window.setTimeout(cb, 80);
      return;
    }
    var sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    state.fenceSync = sync;
    gl.flush();
    var poll = function () {
      if (state.disposed) {
        if (sync) gl.deleteSync(sync);
        state.fenceSync = null;
        return;
      }
      var status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (status === gl.UNSIGNALED) {
        state.timeoutId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        state.fenceSync = null;
        state.timeoutId = window.setTimeout(cb, 80);
      }
    };
    state.timeoutId = window.setTimeout(poll, 5);
  }

  function requestFrame() {
    // После простоя Clock вернул бы огромный delta: сбрасываем его до планирования.
    if (state.idle && state.clock) state.clock.getDelta();
    state.idle = false;
    scheduleNext();
  }

  function scheduleScreenRefresh() {
    clearTimeout(state.screenRefreshTimer);
    state.screenRefreshTimer = setTimeout(function () {
      if (state.disposed) return;
      requestFrame();
    }, 60000);
  }

  function scheduleNext() {
    if (state.disposed || state.scheduled || state.idle) return;
    if (state.paused || document.hidden) return;
    state.scheduled = true;
    if (state.software) afterDraw(tick);
    else state.frameId = requestAnimationFrame(tick);
  }

  function stepUserMotion(delta, damp14) {
    if (!state.isDragging && state.spinVelocity <= 0.01) {
      state.userDragYaw += (0 - state.userDragYaw) * damp14;
    }
    if (!state.isDragging) {
      state.userDragPitch += (0 - state.userDragPitch) * damp14;
    }
    if (state.spinVelocity > 0.01) {
      var spinStep = Math.min(state.spinVelocity, delta * 9.5);
      state.spinYaw += spinStep;
      state.spinVelocity -= spinStep;
    } else if (state.spinYaw !== 0) {
      state.spinYaw = 0;
    }
  }

  function tick() {
    state.scheduled = false;
    state.idle = false;
    if (state.disposed) return;
    if (state.paused || document.hidden) return;

    var delta = Math.min(state.clock.getDelta(), 0.08);
    var elapsed = state.clock.getElapsedTime();

    if (state.dataVersion !== state.syncedVersion) syncSceneData();

    var reduced = state.reducedMotion;
    var damp75 = dampFactor(delta, 7.5, reduced);
    var damp8 = dampFactor(delta, 8, reduced);
    var damp5 = dampFactor(delta, 5, reduced);
    var damp4 = dampFactor(delta, 4, reduced);
    var damp14 = dampFactor(delta, 14, reduced);

    state.pointerSmooth.x += (state.pointer.x - state.pointerSmooth.x) * damp5;
    state.pointerSmooth.y += (state.pointer.y - state.pointerSmooth.y) * damp5;

    stepUserMotion(delta, damp14);

    if (elapsed - state.lastScreenRefresh > 60) {
      state.lastScreenRefresh = elapsed;
      var refreshSlide = activeSlide();
      var refreshId = refreshSlide ? String(refreshSlide.dataset.id) : '';
      var refreshCassette = state.cassetteMap ? state.cassetteMap.get(refreshId) : null;
      var refreshItem = state.itemMap ? state.itemMap[refreshId] : null;
      if (refreshCassette && refreshItem)
        updateScreen(refreshCassette, refreshItem, screenIntentFor(refreshId));
    }

    var currentActiveId = activeId();
    if (currentActiveId !== state.lastActiveId) {
      var previousActiveId = state.lastActiveId;
      state.lastActiveId = currentActiveId;
      state.intentKey = '';
      resetScreenIntents(previousActiveId, currentActiveId);
      updateStageMeta();
      renderDock();
      if (window.NovaApp) window.NovaApp.updateMetrics();
    }

    var list = state.entries;
    var activeIdx = 0;
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === currentActiveId) {
        activeIdx = i;
        break;
      }
    }

    // Плавное открытие крышки активного карго-бокса при детальном просмотре
    var detailOpen = isDetailViewOpen() && list.length > 0;
    var targetLidAngle = detailOpen ? 1.05 : 0;
    var targetDetailLift = detailOpen ? 1 : 0;
    var moving = false;

    var detailMotion =
      Math.abs(targetLidAngle - state.lidAngle) > 0.002 ||
      Math.abs(targetDetailLift - state.detailLift) > 0.002;
    if (detailMotion) moving = true;
    state.lidAngle += (targetLidAngle - state.lidAngle) * damp8;
    state.detailLift += (targetDetailLift - state.detailLift) * damp75;

    var damp7 = dampFactor(delta, 7, reduced);

    if (list.length === 0) {
      state.carouselPos = -1;
      state.carouselLen = 0;
      state.lastStepDir = 0;
    } else if (state.carouselPos < 0 || state.carouselLen !== list.length) {
      state.carouselPos = activeIdx;
      state.carouselLen = list.length;
      state.lastStepDir = 0;
    } else {
      var posDiff = activeIdx - state.carouselPos;
      if (posDiff > list.length / 2) posDiff -= list.length;
      if (posDiff < -list.length / 2) posDiff += list.length;
      if (list.length === 2 && Math.abs(Math.abs(posDiff) - 1) < 0.05 && state.lastStepDir) {
        posDiff = state.lastStepDir;
      }
      if (Math.abs(posDiff) > 0.0008) {
        state.carouselPos =
          (((state.carouselPos + posDiff * damp7) % list.length) + list.length) % list.length;
        moving = true;
      } else {
        state.carouselPos = activeIdx;
        state.lastStepDir = 0;
      }
    }

    var activeOffset = list.length ? state.carouselPos : 0;
    state.raycastList = [];
    for (var idx = 0; idx < list.length; idx += 1) {
      var entry = list[idx];
      var cassette = state.cassetteMap.get(entry.id);
      if (!cassette) continue;
      var offset = idx - activeOffset;
      if (offset > list.length / 2) offset -= list.length;
      if (offset < -list.length / 2) offset += list.length;
      var absOffset = Math.abs(offset);
      var wasVisible = cassette.group.visible;
      cassette.group.visible = absOffset <= VISIBLE_RANGE + 0.15 && (!detailOpen || offset === 0);
      if (!cassette.group.visible) continue;
      state.raycastList.push(cassette.group);

      var arch = Math.min(1, absOffset);
      var archSmooth = arch * arch * (3 - 2 * arch);
      var heroWeight = 1 - archSmooth;
      var targetX = offset * STEP_X;
      var targetScale = Math.max(
        0.46,
        HERO_SCALE - archSmooth * (HERO_SCALE - SIDE_SCALE) - Math.max(0, absOffset - 1) * 0.12,
      );
      // Опора плавно переходит от основания паллеты (центр) к дну бокса: бокс стоит на полу.
      var targetY =
        -1.01 - (PALLET_BASE_Y + (CRATE_BOTTOM_Y - PALLET_BASE_Y) * archSmooth) * targetScale;
      var targetZ = 0.72 - archSmooth * 1.12 - Math.pow(Math.max(0, absOffset - 0.35), 1.15) * 0.9;
      var sideSign = offset === 0 ? 1 : offset > 0 ? 1 : -1;
      var sideRotY = Math.max(-0.78, Math.min(0.78, offset * -0.22 - 0.05 * sideSign));
      var targetRotY = sideRotY * archSmooth;

      if (!wasVisible || Math.abs(targetX - cassette.currentX) > STEP_X * 1.6) {
        cassette.currentX = targetX;
        cassette.currentY = targetY;
        cassette.currentZ = targetZ;
        cassette.currentScale = targetScale;
        cassette.currentRotY = targetRotY;
      } else {
        cassette.currentX += (targetX - cassette.currentX) * damp14;
        cassette.currentY += (targetY - cassette.currentY) * damp14;
        cassette.currentZ += (targetZ - cassette.currentZ) * damp14;
        cassette.currentScale += (targetScale - cassette.currentScale) * damp14;
        cassette.currentRotY += (targetRotY - cassette.currentRotY) * damp14;
      }
      if (
        Math.abs(targetX - cassette.currentX) > 0.002 ||
        Math.abs(targetY - cassette.currentY) > 0.002 ||
        Math.abs(targetZ - cassette.currentZ) > 0.002 ||
        Math.abs(targetScale - cassette.currentScale) > 0.002 ||
        Math.abs(targetRotY - cassette.currentRotY) > 0.002
      )
        moving = true;

      cassette.group.position.set(cassette.currentX, cassette.currentY, cassette.currentZ);
      cassette.group.scale.setScalar(cassette.currentScale);
      cassette.group.rotation.y =
        cassette.currentRotY + (state.userDragYaw + state.spinYaw) * heroWeight;
      cassette.group.rotation.x = state.userDragPitch * heroWeight;
      cassette.group.rotation.z = 0;

      if (cassette.shadow) {
        cassette.shadow.visible = cassette.group.visible && list.length > 0;
        if (cassette.shadow.visible) {
          cassette.shadow.position.set(
            cassette.currentX,
            PALLET_BASE_Y * HERO_SCALE - 0.004,
            cassette.currentZ,
          );
          cassette.shadow.scale.setScalar(cassette.currentScale);
          cassette.shadow.rotation.y = cassette.group.rotation.y;
        }
      }

      if (cassette.lidPivot) {
        cassette.lidPivot.rotation.x = -state.lidAngle * heroWeight;
      }

      // Интерьер виден только при реально открытой крышке этого бокса.
      var interiorVisible = heroWeight > 0 && (state.lidAngle > 0.001 || detailOpen);
      if (cassette.interiorFoam) cassette.interiorFoam.visible = interiorVisible;
      if (cassette.interiorCases) cassette.interiorCases.visible = interiorVisible;
      if (cassette.interiorLidFoam) cassette.interiorLidFoam.visible = interiorVisible;

      // 100% непрозрачные боксы #003594 с лёгким приглушением боковых позиций по глубине
      _tmpColor.copy(cassette.dimColor).lerp(cassette.targetColor, heroWeight);
      if (
        Math.abs(cassette.bodyMat.color.r - _tmpColor.r) +
          Math.abs(cassette.bodyMat.color.g - _tmpColor.g) +
          Math.abs(cassette.bodyMat.color.b - _tmpColor.b) >
        0.002
      )
        moving = true;
      cassette.bodyMat.color.lerp(_tmpColor, damp8);
    }

    if (state.cassetteMap) {
      state.cassetteMap.forEach(function (c) {
        if (c.shadow && !c.group.visible) c.shadow.visible = false;
      });
    }

    // Единственный стальной смарт-паллет под центральным активным карго-боксом
    if (state.activePallet) {
      state.activePallet.visible = list.length > 0;
      state.activePallet.rotation.set(state.userDragPitch, state.userDragYaw + state.spinYaw, 0);
      // Клик по выступающей палубе открывает активную закупку, как клик по боксу.
      state.activePallet.userData.requestId = currentActiveId;
      if (state.activePallet.visible && currentActiveId) state.raycastList.push(state.activePallet);
    }

    var cameraX = reduced ? 0 : state.pointerSmooth.x * 0.28;
    var cameraY = 1.32 + state.detailLift * 0.5 - (reduced ? 0 : state.pointerSmooth.y * 0.12);
    if (
      Math.abs(cameraX - state.camera.position.x) > 0.002 ||
      Math.abs(cameraY - state.camera.position.y) > 0.002
    )
      moving = true;
    state.camera.position.x += (cameraX - state.camera.position.x) * damp4;
    state.camera.position.y += (cameraY - state.camera.position.y) * damp4;
    state.camera.lookAt(0, -0.16 + state.detailLift * 0.14, 0);

    if (
      Math.abs(state.pointer.x - state.pointerSmooth.x) > 0.002 ||
      Math.abs(state.pointer.y - state.pointerSmooth.y) > 0.002 ||
      state.spinVelocity > 0.01 ||
      Math.abs(state.spinYaw) > 0.002 ||
      Math.abs(state.userDragYaw) > 0.002 ||
      Math.abs(state.userDragPitch) > 0.002
    )
      moving = true;

    state.renderer.render(state.scene, state.camera);
    if (!moving) {
      state.idle = true;
      scheduleScreenRefresh();
      return;
    }
    scheduleNext();
  }

  function releaseFence() {
    if (!state.fenceSync) return;
    try {
      var gl = state.renderer && state.renderer.getContext();
      if (gl) gl.deleteSync(state.fenceSync);
    } catch (e) {
      /* noop */
    }
    state.fenceSync = null;
  }

  function pause() {
    state.paused = true;
    state.idle = true;
    cancelAnimationFrame(state.frameId);
    clearTimeout(state.timeoutId);
    clearTimeout(state.screenRefreshTimer);
    state.screenRefreshTimer = null;
    releaseFence();
    state.scheduled = false;
  }

  function resume() {
    if (state.disposed || !state.available) return;
    state.paused = false;
    if (state.clock) state.clock.getDelta();
    requestFrame();
  }

  function bindVisibility() {
    listen(document, 'visibilitychange', function () {
      if (document.hidden) pause();
      else resume();
    });
    if (typeof IntersectionObserver !== 'undefined' && state.viewportEl) {
      state.intersectionObserver = new IntersectionObserver(
        function (entries) {
          if (entries[0] && entries[0].isIntersecting) resume();
          else pause();
        },
        { threshold: 0 },
      );
      state.intersectionObserver.observe(state.viewportEl);
    }
  }

  // ── Инициализация ────────────────────────────────────

  function showFallback() {
    var wrap = document.getElementById('nova-scene');
    if (!wrap) return;
    var panel = wrap.querySelector('.webgl-fallback');
    if (panel) panel.classList.add('is-visible');
    var canvas = document.getElementById('cubes-canvas');
    if (canvas) canvas.style.display = 'none';
  }

  function bindReducedMotion() {
    if (!window.matchMedia) return;
    var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    state.reducedMotion = mq.matches;
    if (mq.addEventListener) {
      listen(mq, 'change', function (event) {
        state.reducedMotion = event.matches;
        requestFrame();
      });
    }
  }

  function bindDataObserver() {
    var container = document.getElementById('app-container');
    if (!container || typeof MutationObserver === 'undefined') return;
    state.mutationObserver = new MutationObserver(function (mutations) {
      // Смена active-класса не меняет данные: будим кадр, но не делаем
      // полный syncSceneData (он дорогой и приходится на старт анимации).
      var hasDataChange = mutations.some(function (m) {
        return m.type === 'childList';
      });
      if (hasDataChange) state.dataVersion += 1;
      requestFrame();
    });
    state.mutationObserver.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
  }

  function bindModalObserver() {
    var modal = document.getElementById('modal-view');
    if (!modal || typeof MutationObserver === 'undefined') return;
    state.modalObserver = new MutationObserver(function () {
      requestFrame();
    });
    state.modalObserver.observe(modal, {
      attributes: true,
      attributeFilter: ['style', 'class'],
    });
  }

  function bindFontsRefresh() {
    if (!document.fonts || !document.fonts.ready) return;
    document.fonts.ready.then(function () {
      if (state.disposed || !state.cassetteMap) return;
      state.cassetteMap.forEach(function (c) {
        var item = state.itemMap ? state.itemMap[c.id] : null;
        if (!item) return;
        drawScreenCanvas(c.screenCanvas, item, screenIntentFor(c.id));
        c.screenTex.needsUpdate = true;
      });
      if (state.shared && typeof state.shared.repaintLogoTex === 'function') {
        state.shared.repaintLogoTex();
      }
      requestFrame();
    });
  }

  function init() {
    if (state.ready && !state.disposed) return;
    state.ready = true;
    state.disposed = false;
    state.available = false;
    state.paused = false;
    state.scheduled = false;
    state.idle = false;
    state.syncedVersion = -1;
    state.lastActiveId = '';
    state.carouselPos = -1;
    state.carouselLen = 0;
    state.lastStepDir = 0;
    state.intentKey = '';
    state.lastStageCode = null;
    state.spinVelocity = 0;
    state.spinYaw = 0;
    state.lidAngle = 0;
    state.detailLift = 0;
    state.userDragYaw = 0;
    state.userDragPitch = 0;
    state.pointer.x = 0;
    state.pointer.y = 0;
    state.pointerSmooth.x = 0;
    state.pointerSmooth.y = 0;
    state.isDragging = false;
    state.activePointerId = null;
    state.raycastList = [];
    state.lastScreenRefresh = 0;
    state.reducedMotion = prefersReducedMotion();

    var wrap = document.getElementById('nova-scene');
    var canvas = document.getElementById('cubes-canvas');
    if (!canvas && wrap) {
      canvas = document.createElement('canvas');
      canvas.id = 'cubes-canvas';
      canvas.className = 'stage-canvas';
      canvas.setAttribute('aria-label', '3D-карусель закупок');
      wrap.insertBefore(canvas, wrap.firstChild);
    }
    // Pager живёт в top bar и не зависит от WebGL: создаём до проверки THREE,
    // чтобы fallback-режим не оставлял статус пустым.
    ensureStagePager();
    updateStagePager();
    if (!canvas || typeof THREE === 'undefined') {
      state.ready = false;
      showFallback();
      return;
    }
    var isSoftwareGl = detectSoftwareGl();
    state.software = isSoftwareGl;
    state.quality = detectQuality(isSoftwareGl);
    state.config = QUALITY[state.quality];
    var q = state.config;
    try {
      var renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: q.antialias,
        alpha: true,
        powerPreference: 'high-performance',
      });
      state.renderer = renderer;
      canvas.setAttribute('role', 'img');
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.shadowMap.enabled = q.shadows;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setClearColor(0x000000, 0);

      var scene = new THREE.Scene();
      state.scene = scene;

      var pmrem = new THREE.PMREMGenerator(renderer);
      state.envTex = pmrem.fromScene(new THREE.RoomEnvironment(renderer), 0.04).texture;
      scene.environment = state.envTex;
      pmrem.dispose();

      var camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
      camera.position.set(0, 1.32, 6.45);
      camera.lookAt(0, -0.16, 0);
      state.camera = camera;

      // Студийное освещение из целевого репозитория (высокий контраст и мягкие тени)
      scene.add(new THREE.HemisphereLight(0xfffaf5, 0xc2bab2, 0.55));
      var keyLight = new THREE.DirectionalLight(0xfff5ea, 1.4);
      keyLight.position.set(-3.4, 6.2, 5.4);
      if (q.shadows) {
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.camera.near = 0.5;
        keyLight.shadow.camera.far = 26;
        keyLight.shadow.camera.left = -9;
        keyLight.shadow.camera.right = 9;
        keyLight.shadow.camera.top = 8;
        keyLight.shadow.camera.bottom = -8;
        keyLight.shadow.bias = -0.0005;
      }
      scene.add(keyLight);
      state.keyLight = keyLight;
      var fillLight = new THREE.DirectionalLight(0xfff0e2, 0.25);
      fillLight.position.set(3.5, 3.2, 3.8);
      scene.add(fillLight);
      var rimLight = new THREE.DirectionalLight(0xedf4ff, 0.8);
      rimLight.position.set(4.8, 3.0, -4.0);
      scene.add(rimLight);

      buildShared(renderer);

      // Единственный стальной смарт-паллет с рифлёной палубой под активным карго-боксом
      var activePallet = new THREE.Group();
      var addPalletPart = function (geo, mat) {
        var mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = q.shadows;
        mesh.receiveShadow = q.shadows;
        activePallet.add(mesh);
      };
      addPalletPart(state.shared.palletChassisGeo, state.shared.palletChassisMat);
      addPalletPart(state.shared.palletDeckGeo, state.shared.palletDeckMat);
      addPalletPart(state.shared.palletSteelGeo, state.shared.hardwareMat);
      addPalletPart(state.shared.palletBrandGeo, state.shared.palletBrandMat);
      activePallet.position.set(0, 0, 0.72);
      activePallet.scale.setScalar(HERO_SCALE);
      scene.add(activePallet);
      state.activePallet = activePallet;

      var ground = new THREE.Mesh(
        new THREE.PlaneGeometry(24, 12),
        new THREE.ShadowMaterial({ opacity: 0.14 }),
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -1.01;
      ground.receiveShadow = q.shadows;
      scene.add(ground);
      state.ground = ground;

      state.cassetteMap = new Map();
      state.raycaster = new THREE.Raycaster();
      state.clock = new THREE.Clock();
      state.domEl = canvas;
      state.viewportEl = wrap;
      state.available = true;

      // Скрытое зеркало OLED для screen reader: canvas-экран недоступен без текста.
      var screenMirror = document.createElement('div');
      screenMirror.className = 'sr-only';
      screenMirror.id = 'nova-oled-mirror';
      screenMirror.setAttribute('aria-live', 'polite');
      (wrap || document.body).appendChild(screenMirror);
      state.screenMirrorEl = screenMirror;

      resize();
      listen(window, 'resize', resize);
      if (typeof ResizeObserver !== 'undefined') {
        state.resizeObserver = new ResizeObserver(resize);
        state.resizeObserver.observe(wrap);
      }

      bindPointer(canvas);
      bindVisibility();
      bindReducedMotion();
      bindDataObserver();
      bindModalObserver();
      bindFontsRefresh();
      syncSceneData();
      updateStageMeta();
      renderDock();

      renderer.compile(scene, camera);
      state.idle = false;
      scheduleNext();
    } catch (e) {
      console.warn('3D-сцена недоступна:', e);
      dispose();
      showFallback();
    }
  }

  // ── Освобождение ресурсов ──────────────────────────────

  function dispose() {
    state.disposed = true;
    state.ready = false;
    state.available = false;
    state.paused = true;
    state.idle = true;
    cancelAnimationFrame(state.frameId);
    clearTimeout(state.timeoutId);
    clearTimeout(state.hintTimer);
    clearTimeout(state.screenRefreshTimer);
    state.screenRefreshTimer = null;
    clearTimeout(state.screenMirrorTimer);
    state.screenMirrorTimer = null;
    if (state.screenMirrorEl && state.screenMirrorEl.parentNode)
      state.screenMirrorEl.parentNode.removeChild(state.screenMirrorEl);
    state.screenMirrorEl = null;
    state.screenMirrorText = '';
    if (state.pagerEl && state.pagerEl.parentNode)
      state.pagerEl.parentNode.removeChild(state.pagerEl);
    state.pagerEl = null;
    state.pagerPrevEl = null;
    state.pagerNextEl = null;
    state.pagerStatusEl = null;
    state.pagerText = '';
    releaseFence();
    state.scheduled = false;
    unlistenAll();
    if (state.mutationObserver) {
      state.mutationObserver.disconnect();
      state.mutationObserver = null;
    }
    if (state.modalObserver) {
      state.modalObserver.disconnect();
      state.modalObserver = null;
    }
    if (state.resizeObserver) {
      state.resizeObserver.disconnect();
      state.resizeObserver = null;
    }
    if (state.intersectionObserver) {
      state.intersectionObserver.disconnect();
      state.intersectionObserver = null;
    }
    if (state.cassetteMap) {
      state.cassetteMap.forEach(function (c) {
        if (c.shadow && state.scene) state.scene.remove(c.shadow);
        c.screenMat.dispose();
        c.screenTex.dispose();
        c.bodyMat.dispose();
      });
      state.cassetteMap.clear();
      state.cassetteMap = null;
    }
    if (state.activePallet) {
      if (state.scene) state.scene.remove(state.activePallet);
      state.activePallet = null;
    }
    if (state.shared) {
      [
        'palletChassisGeo',
        'palletDeckGeo',
        'palletSteelGeo',
        'palletBrandGeo',
        'tubGeo',
        'lidGeo',
        'interiorFoamGeo',
        'interiorLidFoamGeo',
        'interiorCasesGeo',
        'tubHardwareGeo',
        'lidHardwareGeo',
        'tubStrapsGeo',
        'lidStrapsGeo',
        'bezelGeo',
        'screenGeo',
        'screwGeo',
        'shadowPlaneGeo',
        'logoGeo',
      ].forEach(function (k) {
        if (state.shared[k] && state.shared[k].dispose) state.shared[k].dispose();
      });
      [
        'palletChassisMat',
        'palletDeckMat',
        'palletBrandMat',
        'hardwareMat',
        'strapMat',
        'foamMat',
        'casesMat',
        'bezelMat',
        'screwMat',
        'shadowMat',
        'shadowTex',
        'deckTex',
        'deckBumpTex',
        'logoMat',
        'logoTex',
      ].forEach(function (k) {
        if (state.shared[k] && state.shared[k].dispose) state.shared[k].dispose();
      });
      state.shared = null;
    }
    if (state.ground) {
      if (state.ground.geometry) state.ground.geometry.dispose();
      if (state.ground.material) state.ground.material.dispose();
      state.ground = null;
    }
    if (state.keyLight) {
      if (state.keyLight.shadow && state.keyLight.shadow.map) {
        state.keyLight.shadow.map.dispose();
        state.keyLight.shadow.map = null;
      }
      state.keyLight = null;
    }
    if (state.envTex) {
      state.envTex.dispose();
      state.envTex = null;
    }
    if (state.renderer) {
      state.renderer.dispose();
      try {
        if (state.renderer.forceContextLoss) state.renderer.forceContextLoss();
      } catch (e) {
        /* noop */
      }
      state.renderer = null;
    }
    state.scene = null;
    state.camera = null;
    state.clock = null;
    state.domEl = null;
    state.viewportEl = null;
    state.itemMap = null;
    state.cassetteList = [];
    state.entries = [];
    state.raycastList = [];
    state.intentKey = '';
    state.lastActiveId = '';
    state.carouselPos = -1;
    state.carouselLen = 0;
    state.lastStepDir = 0;
    state.lastStageCode = null;
    state.spinVelocity = 0;
    state.spinYaw = 0;
    state.lidAngle = 0;
    state.detailLift = 0;
    state.isDragging = false;
    state.activePointerId = null;
    var canvas = document.getElementById('cubes-canvas');
    if (canvas) canvas.remove();
  }

  // ── Публичный API ───────────────────────────────────

  function filterByStage(code) {
    novaStageFilter = code || '';
    if (window.resetTablePage) window.resetTablePage();
    document.querySelectorAll('.stage-swatch').forEach(function (dot) {
      dot.classList.toggle('is-active', dot.dataset.stage === novaStageFilter);
    });
    var chip = document.getElementById('nova-filter-chip');
    if (chip) chip.hidden = !novaStageFilter;
    if (typeof render === 'function') render();
  }

  function toggleStageLegend() {
    if (window.NovaApp && window.NovaApp.toggleStageLegend) window.NovaApp.toggleStageLegend();
  }

  window.NovaScene3D = {
    init: init,
    dispose: dispose,
    resize: resize,
    sync: function () {
      state.dataVersion += 1;
      requestFrame();
    },
    filterByStage: filterByStage,
    step: step,
    spin: spinActive,
    setScreenIntent: setScreenIntent,
    toggleStageLegend: toggleStageLegend,
    state: state,
  };

  window.filterByStage = filterByStage;
  window.novaStep = step;

  if (document.readyState === 'complete') {
    init();
  } else {
    document.addEventListener('DOMContentLoaded', init);
  }
})();
