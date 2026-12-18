/* global THREE, purchaseActionFlags, buildRulesContext, isDataAlreadySent, isInvoiceApproved, isSupplierComparisonRequested, hasSavedSupplierComparison, readSupplierComparisonForRender */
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
  var IGPU_RE =
    /Intel.*(UHD|HD|Iris|Graphics)|Radeon\(TM\)\s*Graphics|AMD\s*Radeon.*Vega\s*[3-8]|Mali|Adreno|PowerVR/i;
  var VISIBLE_RANGE = 2;
  // Сосед на границе диапазона ещё полностью непрозрачен, в зоне ±2 плавно
  // растворяется в студийной дымке глубиной (THREE.Fog), затем за FADE_SPAN
  // гаснет по opacity до нуля без резкого скрытия.
  var FADE_SPAN = 0.45;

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
  // Центр уменьшенного OLED чуть выше середины ванны (+0.012): снизу переднюю грань
  // теснит выступающий воротник основания, сверху остаётся место под защёлки крышки.
  var SCREEN_CENTER_Y = (CRATE_BOTTOM_Y + CRATE_TUB_TOP_Y) / 2 + 0.012; // 0.010

  // Шаг карусели уже прежнего (2.75): соседний бокс целиком остаётся в кадре,
  // а его OLED не заезжает под краевые стрелки (см. глубину/угол в tick).
  var STEP_X = 2.5;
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
  };

  var QUALITY = {
    software: {
      pixelRatio: 1,
      shadows: false,
      shadowMapSize: 0,
      antialias: false,
      screenW: 768,
      aniso: 1,
      screws: false,
      lowDetailGeo: true,
      parallax: false,
      // Бюджет процедурных текстур: на слабом GPU 256px вместо 512 (в 4 раза меньше памяти).
      procTexSize: 256,
      logoTexSize: 512,
    },
    low: {
      pixelRatio: 1.25,
      shadows: true,
      shadowMapSize: 512,
      antialias: true,
      screenW: 1024,
      aniso: 4,
      screws: false,
      lowDetailGeo: true,
      parallax: false,
      procTexSize: 256,
      logoTexSize: 512,
    },
    high: {
      pixelRatio: 1.5,
      shadows: true,
      shadowMapSize: 1024,
      antialias: true,
      screenW: 1024,
      aniso: 8,
      screws: true,
      lowDetailGeo: false,
      parallax: true,
      procTexSize: 512,
      logoTexSize: 1024,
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
    spinTarget: 0,
    lidAngle: 0,
    detailOpenT: 0,
    detailLift: 0,
    baseRatio: 1,
    adaptiveRatio: 0,
    emaDelta: 0,
    adaptFrames: 0,
    lastFrameMoving: false,
    shadowDirty: true,
    dynamicNoShadow: false,
    activePointerId: null,
    hoverEl: null,
    focusEl: null,
    hoverCassetteId: '',
    lastDetailOpen: false,
    raycastList: [],
    reducedMotion: false,
    idle: false,
    lastScreenRefresh: 0,
    keyLight: null,
    mutationObserver: null,
    modalObserver: null,
    fenceSync: null,
    screenRefreshTimer: null,
    intentTimer: null,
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
    palletHitProxy: null,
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

  function detectQuality(software, gpuName) {
    if (software) return 'software';
    if (gpuName && IGPU_RE.test(String(gpuName))) return 'low';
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
    var budget = software ? 1050000 : shadows ? 2600000 : 1950000;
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

  function detectGpuInfo() {
    try {
      var canvas = document.createElement('canvas');
      var gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (!gl) return { software: true, renderer: '' };
      var ext = gl.getExtension('WEBGL_debug_renderer_info');
      var param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      var gpu = String(gl.getParameter(param) || '');
      var lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return { software: SOFTWARE_RE.test(gpu), renderer: gpu };
    } catch (e) {
      return { software: true, renderer: '' };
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

    // Компактный сегментный прогресс-бар стадий (8 этапов) под верхней полосой
    var stageTotal = 8;
    var stageOrder = Math.max(1, Math.min(stageTotal, Number(meta && meta.order) || 1));
    var segGap = 6;
    var segMargin = 52;
    var segW = (w - segMargin * 2 - segGap * (stageTotal - 1)) / stageTotal;
    for (var si = 0; si < stageTotal; si += 1) {
      ctx.fillStyle = si < stageOrder ? hexToRgba(meta.color, 0.92) : 'rgba(255,255,255,0.12)';
      ctx.fillRect(segMargin + si * (segW + segGap), 22, segW, 4);
    }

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
    var stageText = meta.code + ' · ' + screenStageShortName(meta);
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

    // Плашка стадии: текст выбираем по фактическому контрасту к цвету плашки
    // (meta.text может не поспевать за кастомным цветом стадии), рамка 2px в цвет текста.
    var pillColors = oledStagePillColors(meta);
    ctx.fillStyle = pillColors.background;
    ctx.fillRect(pillX, pillY, pillW, pillH);
    ctx.strokeStyle = hexToRgba(pillColors.frame, 0.9);
    ctx.lineWidth = 2;
    ctx.strokeRect(pillX + 1, pillY + 1, pillW - 2, pillH - 2);
    ctx.fillStyle = pillColors.text;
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
    // Направление — код (напр. «1320Р»), а не валюта: отделяем его от тега раздела
    // вертикальным разделителем и моноширинным кодовым начертанием, зазор 36px вместо 18.
    var dirX = 52 + badgeW + 36;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(52 + badgeW + 18, 130);
    ctx.lineTo(52 + badgeW + 18, 160);
    ctx.stroke();
    ctx.font = '600 25px ' + mono;
    ctx.fillStyle = '#a5c8ff';
    ctx.fillText(
      truncateToWidth(ctx, String(direction).toUpperCase(), Math.max(0, w - 52 - dirX)),
      dirX,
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
      var desc = typeof getShortDesc === 'function' ? getShortDesc(item) : '';
      ctx.fillStyle = '#ffffff';
      // Кегль 46px и полоса 224–424: одна строка центрируется по средней зоне,
      // а не прилипает к верхней границе с пустотой до цены.
      ctx.font = '600 46px ' + sans;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      var lines = wrapText(ctx, desc, w - 104, 3);
      var lineH = 56;
      var bandTop = 224;
      var bandBottom = 424;
      var startY =
        lines.length <= 2
          ? Math.round(bandTop + (bandBottom - bandTop - lines.length * lineH) / 2)
          : bandTop + 10;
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

    // Статус и дата доставки (если назначена)
    var rawDelDate = actualFields.deliveryDate ? item[actualFields.deliveryDate] : '';
    var rawDelPlace = actualFields.deliveryPlace ? item[actualFields.deliveryPlace] : '';
    var delPlaceStr = Array.isArray(rawDelPlace)
      ? rawDelPlace.filter(Boolean).join(', ')
      : String(rawDelPlace || '');
    var delPlaceClean = delPlaceStr.replace(/\s*\[Доставлено\]\s*/gi, ' ').trim();
    var delDateStr = String(Array.isArray(rawDelDate) ? rawDelDate[0] : rawDelDate || '').trim();
    var delDateMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(delDateStr);
    var delDateLabel = delDateMatch
      ? delDateMatch[3] + '.' + delDateMatch[2] + '.' + delDateMatch[1]
      : delDateStr
        ? typeof getDeadlineDisplay === 'function'
          ? getDeadlineDisplay(delDateStr, false)
          : delDateStr
        : '';
    var delArrivedRaw = actualFields.deliveryArrived ? item[actualFields.deliveryArrived] : null;
    var delArrived =
      Boolean(delDateLabel && delPlaceClean) &&
      (delArrivedRaw === true ||
        delArrivedRaw === 'Y' ||
        delArrivedRaw === '1' ||
        delArrivedRaw === 1 ||
        /\[Доставлено\]/i.test(delPlaceStr));
    if (delDateLabel && delPlaceClean) {
      var delAccent = delArrived ? '#4ade80' : '#c7dc00';
      var delStatusLabel = delArrived ? 'ДОСТАВКА ПРИБЫЛА' : 'ДОСТАВКА НАЗНАЧЕНА';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = delAccent;
      ctx.beginPath();
      ctx.arc(60, 586, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '700 22px ' + mono;
      ctx.fillText(delStatusLabel, 78, 587);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 26px ' + mono;
      ctx.fillText(delDateLabel, w - 52, 587);
    } else {
      var stLabelLower = String((meta && meta.label) || '')
        .toLowerCase()
        .replace(/ё/g, 'е');
      var isCreationOled = meta.code === 'ST-01' || stLabelLower.indexOf('создан') !== -1;
      var sentToWorkOled =
        isCreationOled &&
        (typeof hasBeenSentToWork === 'function'
          ? hasBeenSentToWork(item, stLabelLower)
          : Boolean(
              actualFields.taskVyborSotr &&
              item[actualFields.taskVyborSotr] &&
              String(item[actualFields.taskVyborSotr]).match(/^\d+$/),
            ));
      if (sentToWorkOled) {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#60a5fa';
        ctx.beginPath();
        ctx.arc(60, 586, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '700 22px ' + mono;
        ctx.fillText('ОТПРАВЛЕНО В РАБОТУ', 78, 587);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 20px ' + mono;
        ctx.fillText('ОЖИДАЕТ ИСПОЛНИТЕЛЯ', w - 52, 587);
      }
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Рубиновый тон при отказе
    if (intentKey === 'reject') {
      ctx.fillStyle = 'rgba(220, 38, 38, 0.12)';
      ctx.fillRect(0, 0, w, h);
    }

    // Деликатный стеклянный блик и лёгкая виньетка защитного стекла OLED
    if (typeof ctx.createLinearGradient === 'function') {
      var glassGrad = ctx.createLinearGradient(0, 0, w * 0.65, h * 0.72);
      glassGrad.addColorStop(0, 'rgba(255, 255, 255, 0.045)');
      glassGrad.addColorStop(0.35, 'rgba(255, 255, 255, 0.012)');
      glassGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
      glassGrad.addColorStop(1, 'rgba(0, 0, 0, 0.09)');
      ctx.fillStyle = glassGrad;
      ctx.fillRect(14, 14, w - 28, h - 28);
    }

    ctx.restore();
  }

  function parseHexColor(hex) {
    var c = String(hex || '')
      .trim()
      .replace(/^#/, '');
    if (c.length === 3) {
      c = c
        .split('')
        .map(function (x) {
          return x + x;
        })
        .join('');
    }
    if (c.length !== 6 || /[^0-9a-f]/i.test(c)) return null;
    return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)];
  }

  function relativeLuminance(rgb) {
    var channel = function (v) {
      var s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
  }

  // Текст плашки стадии с максимальным контрастом к её фону: для светлых стадий
  // (ST-01 #B0B2B5 и т.п.) — тёмный, для тёмных — белый, независимо от meta.text.
  function oledStagePillColors(meta) {
    var bg = String((meta && meta.color) || '#B0B2B5');
    var rgb = parseHexColor(bg);
    var dark = '#141414';
    var light = '#ffffff';
    if (!rgb) {
      var fallbackText = String((meta && meta.text) || light);
      return { background: bg, text: fallbackText, frame: fallbackText };
    }
    var lum = relativeLuminance(rgb);
    var darkLum = relativeLuminance(parseHexColor(dark));
    var contrastDark = (lum + 0.05) / (darkLum + 0.05);
    var contrastLight = 1.05 / (lum + 0.05);
    var text = contrastDark >= contrastLight ? dark : light;
    return { background: bg, text: text, frame: text };
  }

  // OLED показывает короткое обозначение реальной стадии (не canned slot.shortName):
  // напр. «ОБРАБОТКА ВХОДЯЩЕГО СЧЁТА» -> «СЧЁТ». Ширина плашки режется в drawScreenCanvas.
  function screenStageShortName(meta) {
    var label = String((meta && meta.label) || '').trim();
    if (window.NovaData && typeof window.NovaData.screenStageShortName === 'function') {
      return window.NovaData.screenStageShortName(label || (meta && meta.shortName) || '');
    }
    var normalized = label.toLowerCase().replace(/ё/g, 'е');
    var rules = [
      [/отмен|провал/, 'ОТМЕНЕНО'],
      [/исполн|выполн|заверш|успех/, 'ВЫПОЛНЕНО'],
      [/сбор|заполнен/, 'СБОР ДАННЫХ'],
      [/загруз/, 'ЗАГРУЗКА'],
      [/достав/, 'ДОСТАВКА'],
      [/корректир|доработ/, 'КОРРЕКТИРОВКА'],
      [/соглас/, 'СОГЛАСОВАНИЕ'],
      [/(?:^|[^а-яa-z])счет/, 'СЧЁТ'],
      [/оплат/, 'ОПЛАТА'],
      [/получ/, 'ПОЛУЧЕНИЕ'],
      [/ожида/, 'ОЖИДАНИЕ'],
      [/подтверд/, 'ПОДТВЕРЖДЕНИЕ'],
      [/создан/, 'СОЗДАНИЕ'],
    ];
    for (var i = 0; i < rules.length; i += 1) {
      if (rules[i][0].test(normalized)) return rules[i][1];
    }
    return (label || String((meta && meta.shortName) || '')).toUpperCase().slice(0, 18);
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

  // Уровень срочности закупки для аппаратного LED-модуля:
  // 'overdue' — просрочено, 'soon' — осталось <= 3 суток, 'normal' — в норме.
  function urgencyLevelFor(item, nowMs) {
    if (!item) return 'normal';
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    if (window.NovaData && typeof window.NovaData.isPurchaseOverdue === 'function') {
      if (window.NovaData.isPurchaseOverdue(item)) return 'overdue';
    }
    var fields = typeof actualFields === 'object' && actualFields ? actualFields : {};
    var raw = fields.deadlineZakup ? item[fields.deadlineZakup] : item.deadlineZakup;
    if (!raw) return 'normal';
    var ts = new Date(raw).getTime();
    if (!Number.isFinite(ts)) return 'normal';
    if (ts < now) return 'overdue';
    if (ts - now <= 3 * 24 * 60 * 60 * 1000) return 'soon';
    return 'normal';
  }

  // Отрисовка 8-сегментного световода LED-модуля (64×8 px, ~2 КБ):
  // показывает цвет стадии, маркер срочности (янтарь <=3 дн. / алый при просрочке)
  // и одноразовый световой прогон слева направо (waveT: 0 -> 1).
  function drawLedCanvas(canvas, stageColor, urgency, waveT, glowWeight, waveColor) {
    var ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
    if (!ctx) return;
    var w = canvas.width || 64;
    var h = canvas.height || 8;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#090b10';
    ctx.fillRect(0, 0, w, h);

    var segs = 8;
    var padX = 2;
    var gap = 2;
    var segW = (w - padX * 2 - gap * (segs - 1)) / segs;
    var activeWave = waveT >= 0 && waveT < 1;
    var waveHead = activeWave ? waveT * (segs + 2.5) - 1.25 : -10;
    var brightness = 0.62 + 0.38 * Math.max(0, Math.min(1, glowWeight));
    var baseColor = stageColor || '#B0B2B5';
    var pulseColor = waveColor || baseColor;

    for (var i = 0; i < segs; i += 1) {
      var x = padX + i * (segW + gap);
      var segColor = baseColor;
      var segAlpha = brightness;

      if (urgency === 'overdue') {
        // Чёткий аварийный паттерн: крайние и чётные маяки горят ярко-алым,
        // внутренние — глубоким рубиновым, чтобы срочность считывалась с первого взгляда.
        segColor = i === 0 || i === segs - 1 || i % 2 === 0 ? '#ef4444' : '#991b1b';
        segAlpha = i === 0 || i === segs - 1 ? 1 : 0.85 * brightness;
      } else if (urgency === 'soon') {
        // Скоро срок (<= 3 дней): правые 2 сегмента горят тёплым янтарём.
        if (i >= segs - 2) {
          segColor = '#f59e0b';
          segAlpha = Math.min(1, brightness + 0.18);
        }
      }

      var waveBoost = 0;
      if (activeWave) {
        var dist = i - waveHead;
        // Асимметричный световой шлейф: яркий фронт и плавный хвост позади волны.
        if (dist <= 0.6 && dist >= -2.4) {
          waveBoost = dist >= 0 ? 1 - dist / 0.6 : Math.max(0, 1 + dist / 2.4);
          waveBoost = waveBoost * waveBoost;
        }
      }

      ctx.fillStyle = hexToRgba(waveBoost > 0.35 ? pulseColor : segColor, Math.min(1, segAlpha));
      ctx.fillRect(x, 1, segW, h - 2);

      // Светлое ядро диода в центре сегмента (эффект объёмного световода).
      var coreAlpha = Math.min(1, 0.28 * brightness + 0.72 * waveBoost);
      var coreColor =
        urgency === 'overdue' && !activeWave
          ? '#fca5a5'
          : urgency === 'soon' && i >= segs - 2 && !activeWave
            ? '#fde68a'
            : '#ffffff';
      ctx.fillStyle = hexToRgba(coreColor, coreAlpha);
      ctx.fillRect(x + 1, 2, Math.max(1, segW - 2), Math.max(2, h - 4));
    }
  }

  function triggerLedWave(cassette, waveColor, duration) {
    if (!cassette) return;
    if (state.reducedMotion) {
      cassette.ledWaveT = 1;
      cassette.ledDirty = true;
      return;
    }
    cassette.ledWaveT = 0;
    cassette.ledWaveDur = duration || 0.65;
    cassette.ledWaveColor = waveColor || cassette.ledColor || '#ffffff';
    cassette.ledDirty = true;
    requestFrame();
  }

  function pulseLed(id, color) {
    if (!state.cassetteMap) return;
    var targetId = id !== undefined && id !== null && id !== '' ? String(id) : activeId();
    var cassette = state.cassetteMap.get(targetId);
    if (!cassette) return;
    triggerLedWave(cassette, color || cassette.ledColor, 0.65);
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

  // LOD-генератор: на low/software мелкие фаски (<= 2 см) заменяются BoxGeometry,
  // а крупные стенки получают 1 сегмент вместо 2 — минус ~55% вершин при том же силуэте.
  function makePartBox(w, h, d, segs, radius, lowDetail) {
    if (lowDetail && radius <= 0.02) {
      return new THREE.BoxGeometry(w, h, d);
    }
    var useSegs = lowDetail ? Math.max(1, segs - 1) : segs;
    return new THREE.RoundedBoxGeometry(w, h, d, useSegs, radius);
  }

  // Для микродеталей (фаска <= 5 мм, незаметная с дистанции камеры) используем
  // чистый BoxGeometry: 12 треугольников вместо 108 — резкие индустриальные грани без лишних вершин.
  function makeCrispBox(w, h, d) {
    return new THREE.BoxGeometry(w, h, d);
  }

  function freezeStaticMatrix(obj) {
    if (!obj) return obj;
    obj.updateMatrix();
    obj.matrixAutoUpdate = false;
    return obj;
  }

  function buildIndustrialPalletGeometries(lowDetail) {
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
      var skid = makePartBox(skidW, skidH, PALLET_D, 1, 0.01, lowDetail);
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
        var block = makePartBox(blockW, blockH, blockD, 1, 0.014, lowDetail);
        block.translate(skidXs[xi], blockY, blockZs[zi]);
        chassisParts.push(toCompatiblePart(block, false));
      }
    }

    // 3. Верхняя стальная С-образная периметральная рама платформы
    var frameH = 0.052;
    var frameY = PALLET_BASE_Y + skidH + blockH + frameH / 2;
    var upperFrame = makePartBox(PALLET_W + 0.04, frameH, PALLET_D + 0.04, 1, 0.012, lowDetail);
    upperFrame.translate(0, frameY, 0);
    chassisParts.push(toCompatiblePart(upperFrame, false));

    // 4. Рифлёная антискользящая стальная палуба (верх на CRATE_BOTTOM_Y = -0.602)
    var deckH = 0.016;
    var deckY = CRATE_BOTTOM_Y - deckH / 2;
    var deckPlate = makePartBox(PALLET_W - 0.1, deckH, PALLET_D - 0.1, 1, 0.005, lowDetail);
    deckPlate.translate(0, deckY, 0);
    deckParts.push(toCompatiblePart(deckPlate, true));

    // 5. Четыре угловых литых замка и ограничительные упоры под бокс
    var cornerW = 0.22;
    var cornerH = 0.068;
    var cornerD = 0.22;
    var cornerY = frameY + 0.004;
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        var casting = makePartBox(cornerW, cornerH, cornerD, 1, 0.014, lowDetail);
        casting.translate(sx * (PALLET_W / 2 - 0.08), cornerY, sz * (PALLET_D / 2 - 0.08));
        steelParts.push(toCompatiblePart(casting, false));

        var lug = makePartBox(0.08, 0.026, 0.08, 1, 0.008, lowDetail);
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
        var anchor = makePartBox(0.11, 0.052, 0.042, 1, 0.01, lowDetail);
        anchor.translate(x, frameY + 0.004, sz * (PALLET_D / 2 + 0.025));
        steelParts.push(toCompatiblePart(anchor, false));
      });
    });

    // 6. Фирменные накладные молдинги #003594 по периметру рамы паллета
    var railH = 0.018;
    var railThick = 0.012;
    [-1, 1].forEach(function (sz) {
      var fbRail = makeCrispBox(PALLET_W - 0.44, railH, railThick);
      fbRail.translate(0, frameY, sz * (PALLET_D / 2 + 0.022));
      brandParts.push(toCompatiblePart(fbRail, false));
    });
    [-1, 1].forEach(function (sx) {
      var lrRail = makeCrispBox(railThick, railH, PALLET_D - 0.44);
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

  function buildCargoCrateGeometries(lowDetail) {
    var tubParts = [];
    var lidParts = [];
    var foamParts = [];
    var lidFoamParts = [];
    var casesParts = [];
    var casesHwParts = [];
    var tubHwParts = [];
    var lidHwParts = [];
    var lidLatchParts = [];
    var tubStrapParts = [];
    var lidStrapParts = [];

    // 1. Полый нижний карго-отсек (дно + 4 толстые стенки с фасками + силовой воротник)
    var tubH = CRATE_TUB_TOP_Y - CRATE_BOTTOM_Y; // 1.20
    var tubCenterY = CRATE_BOTTOM_Y + tubH / 2; // -0.002
    var wallT = 0.14;

    // Ванна и крышка сохраняют UV (keepUv=true): на них работает процедурная
    // микротекстура полимера bodyMat. Остальная фурнитура остаётся без UV ради памяти.
    var bottomFloor = makePartBox(CRATE_W, 0.14, CRATE_D - 0.004, 2, 0.035, lowDetail);
    bottomFloor.translate(0, CRATE_BOTTOM_Y + 0.07, 0);
    tubParts.push(toCompatiblePart(bottomFloor, true));

    [-1, 1].forEach(function (sz) {
      var fbWall = makePartBox(CRATE_W, tubH, wallT, 2, 0.035, lowDetail);
      fbWall.translate(0, tubCenterY, sz * (CRATE_D / 2 - wallT / 2));
      tubParts.push(toCompatiblePart(fbWall, true));
    });

    [-1, 1].forEach(function (sx) {
      var lrWall = makePartBox(wallT - 0.002, tubH, CRATE_D - wallT * 1.4, 2, 0.025, lowDetail);
      lrWall.translate(sx * (CRATE_W / 2 - wallT / 2), tubCenterY, 0);
      tubParts.push(toCompatiblePart(lrWall, true));

      // Горизонтальные силовые рёбра жёсткости и боковые ручки переноски
      // (видны у боковых боксов в дуге карусели; сливаются в tubGeo/tubHardwareGeo = 0 новых draw calls).
      [-0.445, 0.495].forEach(function (ribY) {
        var sideRib = makePartBox(0.022, 0.044, CRATE_D - 0.36, 1, 0.008, lowDetail);
        sideRib.translate(sx * (CRATE_W / 2 + 0.006), ribY, 0);
        tubParts.push(toCompatiblePart(sideRib, true));
      });
      var sideHandleBar = makePartBox(0.024, 0.024, 0.38, 1, 0.006, lowDetail);
      sideHandleBar.translate(sx * (CRATE_W / 2 + 0.026), 0.485, 0);
      tubHwParts.push(toCompatiblePart(sideHandleBar, false));
      [-0.17, 0.17].forEach(function (hz) {
        var sideHandlePost = makePartBox(0.026, 0.032, 0.034, 1, 0.006, lowDetail);
        sideHandlePost.translate(sx * (CRATE_W / 2 + 0.013), 0.485, hz);
        tubHwParts.push(toCompatiblePart(sideHandlePost, false));
      });
    });

    var baseCollar = makePartBox(CRATE_W + 0.035, 0.08, CRATE_D + 0.035, 1, 0.015, lowDetail);
    baseCollar.translate(0, CRATE_BOTTOM_Y + 0.04, 0);
    tubParts.push(toCompatiblePart(baseCollar, true));

    // Декоративная утопленная ниша-рамка вокруг OLED: 4 тонких планок, слитых
    // в tubGeo (ноль новых мешей и draw call). Внешний контур 1.62×1.06 при безеле
    // 1.54×0.98: между безелем и нишей зазор 0.018, сверху ниша не доходит до
    // линии разъёма (0.540 < 0.598), оставляя место защёлкам на стропах.
    var nicheOuterW = 1.62;
    var nicheOuterH = 1.06;
    var nicheBar = 0.022;
    var nicheDepth = 0.016;
    var nicheZ = CRATE_D / 2 + nicheDepth / 2 - 0.004;
    [-1, 1].forEach(function (sy) {
      var nicheTopBottom = makeCrispBox(nicheOuterW, nicheBar, nicheDepth);
      nicheTopBottom.translate(0, SCREEN_CENTER_Y + sy * (nicheOuterH / 2 - nicheBar / 2), nicheZ);
      tubParts.push(toCompatiblePart(nicheTopBottom, true));
    });
    [-1, 1].forEach(function (sx) {
      var nicheSide = makeCrispBox(nicheBar, nicheOuterH - nicheBar * 2, nicheDepth);
      nicheSide.translate(sx * (nicheOuterW / 2 - nicheBar / 2), SCREEN_CENTER_Y, nicheZ);
      tubParts.push(toCompatiblePart(nicheSide, true));
    });

    // 2. Откидная крышка (в локальной системе координат lidPivot вокруг задней петли)
    var lidLocalZ = -LID_HINGE_Z; // 0.6875 -> центр в z=0 при закрытой крышке
    var lidCap = makePartBox(CRATE_W, 0.08, CRATE_D, 2, 0.03, lowDetail);
    lidCap.translate(0, 0.04, lidLocalZ);
    lidParts.push(toCompatiblePart(lidCap, true));

    var lidRim = makePartBox(CRATE_W + 0.035, 0.08, CRATE_D + 0.035, 1, 0.015, lowDetail);
    lidRim.translate(0, 0.06, lidLocalZ);
    lidParts.push(toCompatiblePart(lidRim, true));

    // Наружный периметральный стык-уплотнитель на линии разъёма крышки (0 новых draw calls)
    var gasketFB = new THREE.BoxGeometry(CRATE_W + 0.016, 0.01, 0.012);
    [-1, 1].forEach(function (sz) {
      var g = gasketFB.clone();
      g.translate(0, CRATE_TUB_TOP_Y - 0.004, sz * (CRATE_D / 2 + 0.004));
      tubStrapParts.push(toCompatiblePart(g, false));
    });
    gasketFB.dispose();
    var gasketLR = new THREE.BoxGeometry(0.012, 0.01, CRATE_D + 0.016);
    [-1, 1].forEach(function (sx) {
      var g = gasketLR.clone();
      g.translate(sx * (CRATE_W / 2 + 0.004), CRATE_TUB_TOP_Y - 0.004, 0);
      tubStrapParts.push(toCompatiblePart(g, false));
    });
    gasketLR.dispose();

    // 3. Внутренний ложемент из плотного EVA-пенополимера и 3 модульных кейса
    var foamBase = new THREE.BoxGeometry(
      CRATE_W - wallT * 2 + 0.02,
      0.64,
      CRATE_D - wallT * 2 + 0.02,
    );
    foamBase.translate(0, -0.1, 0);
    // UV сохранены и у EVA: на них работает bump микротекстуры foamMat.
    foamParts.push(toCompatiblePart(foamBase, true));

    // Периметральный резиновый уплотнитель по верхнему торцу отсека
    [-1, 1].forEach(function (sz) {
      var sealFB = new THREE.BoxGeometry(CRATE_W - 0.22, 0.03, 0.035);
      sealFB.translate(0, CRATE_TUB_TOP_Y - 0.015, sz * (CRATE_D / 2 - wallT + 0.006));
      foamParts.push(toCompatiblePart(sealFB, true));
    });
    [-1, 1].forEach(function (sx) {
      var sealLR = new THREE.BoxGeometry(0.035, 0.03, CRATE_D - 0.24);
      sealLR.translate(sx * (CRATE_W / 2 - wallT + 0.006), CRATE_TUB_TOP_Y - 0.015, 0);
      foamParts.push(toCompatiblePart(sealLR, true));
    });

    // Внутренний уплотнитель крышки
    var lidFoam = makePartBox(CRATE_W - 0.28, 0.026, CRATE_D - 0.28, 1, 0.006, lowDetail);
    lidFoam.translate(0, 0.004, lidLocalZ);
    lidFoamParts.push(toCompatiblePart(lidFoam, true));

    // Три модульных закупочных кейса внутри открываемого отсека
    var case1 = makePartBox(0.76, 0.34, 0.92, 1, 0.02, lowDetail);
    case1.translate(-0.41, 0.39, 0);
    casesParts.push(toCompatiblePart(case1, false));

    var case2 = makePartBox(0.76, 0.32, 0.44, 1, 0.02, lowDetail);
    case2.translate(0.41, 0.38, 0.24);
    casesParts.push(toCompatiblePart(case2, false));

    var case3 = makePartBox(0.76, 0.35, 0.44, 1, 0.02, lowDetail);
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
            var capX = makeCrispBox(armLen, thick, cornerW);
            capX.translate(
              sx * (rimHalfW + thick * 0.45 - armLen / 2),
              capY + yShift,
              sz * (rimHalfD + thick * 0.45 - cornerW / 2) + zShift,
            );
            targetHw.push(toCompatiblePart(capX, false));

            // capZ укорочен на угол: верхний квадрат угла целиком у capX, без дубля граней.
            var capZ = makeCrispBox(cornerW, thick, armLen - cornerW);
            capZ.translate(
              sx * (rimHalfW + thick * 0.45 - cornerW / 2),
              capY + yShift,
              sz * (rimHalfD + thick * 0.45 - (armLen + cornerW) / 2) + zShift,
            );
            targetHw.push(toCompatiblePart(capZ, false));
          }

          var frontRim = makeCrispBox(armLen, flangeH, thick);
          frontRim.translate(
            sx * (rimHalfW + thick * 0.45 - armLen / 2),
            rimBandY + yShift,
            faceZ + zShift,
          );
          targetHw.push(toCompatiblePart(frontRim, false));

          var frontPillar = makeCrispBox(cornerW, pillarH, thick);
          frontPillar.translate(
            sx * (rimHalfW + thick * 0.45 - cornerW / 2),
            pillarY + yShift,
            faceZ + zShift,
          );
          targetHw.push(toCompatiblePart(frontPillar, false));

          var sideRim = makeCrispBox(thick, flangeH, armLen);
          sideRim.translate(
            faceX,
            rimBandY + yShift,
            sz * (rimHalfD + thick * 0.45 - armLen / 2) + zShift,
          );
          targetHw.push(toCompatiblePart(sideRim, false));

          var sidePillar = makeCrispBox(thick, pillarH, cornerW);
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
      var buckle = makePartBox(0.095, 0.13, 0.045, 1, 0.015, lowDetail);
      buckle.translate(x, CRATE_BOTTOM_Y + 0.36, -(CRATE_D / 2 + 0.036));
      tubHwParts.push(toCompatiblePart(buckle, false));

      var hingeKnuckle = makePartBox(0.09, 0.045, 0.035, 1, 0.01, lowDetail);
      hingeKnuckle.translate(x, CRATE_TUB_TOP_Y - 0.01, LID_HINGE_Z + 0.0035);
      tubHwParts.push(toCompatiblePart(hingeKnuckle, false));

      // Верхняя скоба замка вынесена в lidLatchesGeo в локальных координатах
      // latchPivot (ось на y=0.068, z=lidLocalZ*2+0.012) для двухфазного откидывания.
      var lidLatch = makePartBox(0.088, 0.06, 0.032, 1, 0.008, lowDetail);
      lidLatch.translate(x, -0.03, 0);
      lidLatchParts.push(toCompatiblePart(lidLatch, false));

      // Нижняя половина передней защёлки на линии стропы — двухсоставная:
      // полимерный корпус (в tubGeo, синий) + стальная пластина на его лицевой грани
      // (в tubHardwareGeo). Верхняя стальная скоба крышки выше с зазором 0.012 —
      // линия разъёма читается между пластиной и скобой.
      var latchHousing = makePartBox(0.116, 0.046, 0.032, 1, 0.008, lowDetail);
      latchHousing.translate(x, CRATE_TUB_TOP_Y - 0.026, CRATE_D / 2 + 0.016);
      tubParts.push(toCompatiblePart(latchHousing, true));

      // Пластина шире стропы (0.08 против 0.055), как верхняя скоба: иначе она
      // тонет в чёрной стропе и двухсоставность защёлки не читается.
      var latchPlate = makeCrispBox(0.08, 0.034, 0.01);
      latchPlate.translate(x, CRATE_TUB_TOP_Y - 0.028, CRATE_D / 2 + 0.037);
      tubHwParts.push(toCompatiblePart(latchPlate, false));
    });

    // Металлическое утопленное гнездо под 8-сегментный LED-индикатор на верхней кромке безеля
    // (слито в tubHardwareGeo = 0 лишних draw calls).
    var ledHousing = makeCrispBox(0.58, 0.025, 0.008);
    ledHousing.translate(0, SCREEN_CENTER_Y + 0.468, CRATE_D / 2 + 0.068);
    tubHwParts.push(toCompatiblePart(ledHousing, false));

    // Металлические ручки и клипсы на внутренних модульных кейсах
    // (в отдельном interiorCasesHwGeo, чтобы подниматься вместе с кейсами при открытии).
    [
      [-0.41, 0, 0.56],
      [0.41, 0.24, 0.54],
      [0.41, -0.24, 0.57],
    ].forEach(function (entry) {
      var handle = makePartBox(0.2, 0.022, 0.04, 1, 0.006, lowDetail);
      handle.translate(entry[0], entry[2] + 0.006, entry[1]);
      casesHwParts.push(toCompatiblePart(handle, false));

      [-0.22, 0.22].forEach(function (cx) {
        var clip = makeCrispBox(0.055, 0.024, 0.02);
        clip.translate(
          entry[0] + cx,
          entry[2] - 0.022,
          entry[1] + (entry[1] >= 0 ? 0.215 : -0.215),
        );
        casesHwParts.push(toCompatiblePart(clip, false));
      });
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

    var tubGeo = mergeGeometries(tubParts, true);
    var lidGeo = mergeGeometries(lidParts, true);
    var tubHardwareGeo = mergeGeometries(tubHwParts, false);
    var lidHardwareGeo = mergeGeometries(lidHwParts, false);
    var lidLatchesGeo = mergeGeometries(lidLatchParts, false);
    var tubStrapsGeo = mergeGeometries(tubStrapParts, false);
    var lidStrapsGeo = mergeGeometries(lidStrapParts, false);

    // Слитые закрытые геометрии (ванна + закрытая крышка + скобы):
    // боковые боксы и закрытый центральный бокс рисуются за 3 draw call вместо 7
    // (-20..28 draw calls по карусели) с идентичной геометрией.
    var closedLidBody = lidGeo.clone();
    closedLidBody.translate(0, CRATE_TUB_TOP_Y, LID_HINGE_Z);
    var closedBodyGeo = mergeGeometries([tubGeo.clone(), closedLidBody], true);

    var closedLidStraps = lidStrapsGeo.clone();
    closedLidStraps.translate(0, CRATE_TUB_TOP_Y, LID_HINGE_Z);
    var closedStrapsGeo = mergeGeometries([tubStrapsGeo.clone(), closedLidStraps], false);

    var closedLidHw = lidHardwareGeo.clone();
    closedLidHw.translate(0, CRATE_TUB_TOP_Y, LID_HINGE_Z);
    var closedLatches = lidLatchesGeo.clone();
    closedLatches.translate(0, CRATE_TUB_TOP_Y + 0.068, -LID_HINGE_Z + 0.012);
    var closedHardwareGeo = mergeGeometries(
      [tubHardwareGeo.clone(), closedLidHw, closedLatches],
      false,
    );

    return {
      tubGeo: tubGeo,
      lidGeo: lidGeo,
      closedBodyGeo: closedBodyGeo,
      closedStrapsGeo: closedStrapsGeo,
      closedHardwareGeo: closedHardwareGeo,
      interiorFoamGeo: mergeGeometries(foamParts, true),
      interiorLidFoamGeo: mergeGeometries(lidFoamParts, true),
      interiorCasesGeo: mergeGeometries(casesParts, false),
      interiorCasesHwGeo: mergeGeometries(casesHwParts, false),
      tubHardwareGeo: tubHardwareGeo,
      lidHardwareGeo: lidHardwareGeo,
      lidLatchesGeo: lidLatchesGeo,
      tubStrapsGeo: tubStrapsGeo,
      lidStrapsGeo: lidStrapsGeo,
    };
  }

  // Diamond-plate палубы. Размер задаётся QUALITY (procTexSize): 512 на high,
  // 256 на low/software — генерация только на init, в кадре текстуры не трогаем.
  // Материал палубы тонируется 0x4b5565, поэтому канвас светлый: ромбы #f0f3f7
  // после умножения дают именно тон 0x4b5565, фон — темнее (контраст выше прежнего).
  function createIndustrialDeckTextures(size) {
    var S = size || 512;
    var mapCanvas = document.createElement('canvas');
    mapCanvas.width = S;
    mapCanvas.height = S;
    var mCtx = mapCanvas.getContext('2d');

    var bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = S;
    bumpCanvas.height = S;
    var bCtx = bumpCanvas.getContext('2d');

    if (mCtx && bCtx) {
      mCtx.fillStyle = '#aeb8c4';
      mCtx.fillRect(0, 0, S, S);

      bCtx.fillStyle = '#606060';
      bCtx.fillRect(0, 0, S, S);

      mCtx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      mCtx.lineWidth = 1;
      var lineStep = Math.max(3, Math.round(S / 85));
      for (var y = 0; y < S; y += lineStep) {
        mCtx.beginPath();
        mCtx.moveTo(0, y);
        mCtx.lineTo(S, y);
        mCtx.stroke();
      }

      var stepPx = Math.max(16, S / 16);
      var diamondW = stepPx * 0.44;
      var diamondH = stepPx * 0.16;
      for (var row = 0; row < S / stepPx; row += 1) {
        for (var col = 0; col < S / stepPx; col += 1) {
          var cx = col * stepPx + (row % 2) * (stepPx / 2);
          var cy = row * stepPx + stepPx / 2;
          var angle = (row + col) % 2 === 0 ? Math.PI / 4 : -Math.PI / 4;

          mCtx.save();
          mCtx.translate(cx, cy);
          mCtx.rotate(angle);
          mCtx.fillStyle = '#667180';
          mCtx.fillRect(-diamondW / 2 + 1, -diamondH / 2 + 1.5, diamondW, diamondH);
          mCtx.fillStyle = '#f0f3f7';
          mCtx.fillRect(-diamondW / 2, -diamondH / 2, diamondW, diamondH);
          mCtx.restore();

          bCtx.save();
          bCtx.translate(cx, cy);
          bCtx.rotate(angle);
          bCtx.fillStyle = '#e8e8e8';
          bCtx.fillRect(-diamondW / 2, -diamondH / 2, diamondW, diamondH);
          bCtx.restore();
        }
      }

      var grooveW = Math.max(2, S / 128);
      mCtx.fillStyle = '#2e3642';
      mCtx.fillRect(0, S / 2 - grooveW / 2, S, grooveW);
      mCtx.fillRect(S / 2 - grooveW / 2, 0, grooveW, S);
      bCtx.fillStyle = '#202020';
      bCtx.fillRect(0, S / 2 - grooveW / 2, S, grooveW);
      bCtx.fillRect(S / 2 - grooveW / 2, 0, grooveW, S);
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

  // Микротекстура армированного полимера корпуса: один канвас одновременно
  // bumpMap и roughnessMap (серый шум ±10 уровней вокруг базы 132). Текстура
  // линейная (colorSpace не трогаем — SRGB только у карт цвета), создаётся один
  // раз в buildShared и шарится всеми кассетами; размер — QUALITY procTexSize.
  function createBodyMicroTexture(size) {
    var S = size || 512;
    var canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    var ctx = canvas.getContext('2d');
    if (ctx) {
      if (typeof ctx.createImageData === 'function' && typeof ctx.putImageData === 'function') {
        var img = ctx.createImageData(S, S);
        var data = img.data;
        var seed = 987654321;
        for (var y = 0; y < S; y += 1) {
          for (var x = 0; x < S; x += 1) {
            seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
            var level =
              132 + ((seed >> 8) % 21) - 10 + Math.round(3 * Math.sin(x * 0.11 + y * 0.03));
            var idx = (y * S + x) * 4;
            data[idx] = level;
            data[idx + 1] = level;
            data[idx + 2] = level;
            data[idx + 3] = 255;
          }
        }
        ctx.putImageData(img, 0, 0);
      } else {
        ctx.fillStyle = '#848484';
        ctx.fillRect(0, 0, S, S);
      }
    }
    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 2);
    return tex;
  }

  function createAlternativaLogoTexture(size) {
    var S = size || 1024;
    var canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    var tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    var loadedImg = null;

    var paint = function (brandImg) {
      var ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(S / 1024, 0, 0, S / 1024, 0, 0);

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

  // Двуслойная контактная тень: плотное ядро под основанием + мягкий направленный
  // шлейф от keyLight (-3.4, 6.2, 5.4), чтобы на software/low боксы были приземлены так же, как на high.
  function createContactShadowTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    var ctx = canvas.getContext('2d');
    if (ctx) {
      var ambient = ctx.createRadialGradient(136, 118, 12, 136, 118, 118);
      ambient.addColorStop(0, 'rgba(10, 12, 16, 0.34)');
      ambient.addColorStop(0.58, 'rgba(10, 12, 16, 0.14)');
      ambient.addColorStop(1, 'rgba(10, 12, 16, 0)');
      ctx.fillStyle = ambient;
      ctx.fillRect(0, 0, 256, 256);

      ctx.save();
      ctx.translate(128, 128);
      ctx.scale(1.12, 0.84);
      var core = ctx.createRadialGradient(0, 0, 16, 0, 0, 84);
      core.addColorStop(0, 'rgba(8, 10, 14, 0.56)');
      core.addColorStop(0.62, 'rgba(8, 10, 14, 0.24)');
      core.addColorStop(1, 'rgba(8, 10, 14, 0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(0, 0, 84, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    var tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function buildShared(renderer) {
    if (state.shared) return;
    var q = state.config;
    var lowDetail = !!q.lowDetailGeo;
    var maxAnisotropy = Math.min(q.aniso, renderer.capabilities.getMaxAnisotropy() || 1);
    var shadowTex = createContactShadowTexture();
    var pallet = buildIndustrialPalletGeometries(lowDetail);
    var crate = buildCargoCrateGeometries(lowDetail);
    var deckTextures = createIndustrialDeckTextures(q.procTexSize || 512);
    var bodyMicroTex = createBodyMicroTexture(q.procTexSize || 512);
    var logoResult = createAlternativaLogoTexture(q.logoTexSize || 1024);

    // Три индустриальных шильда (правый, левый, задний) слиты в одну геометрию:
    // минус 2 draw call на каждый видимый бокс без изменений в графике.
    var logoParts = [];
    [
      { x: CRATE_W / 2 + 0.004, y: CRATE_CENTER_Y, z: 0, ry: Math.PI / 2 },
      { x: -(CRATE_W / 2 + 0.004), y: CRATE_CENTER_Y, z: 0, ry: -Math.PI / 2 },
      { x: 0, y: CRATE_CENTER_Y, z: -(CRATE_D / 2 + 0.004), ry: Math.PI },
    ].forEach(function (slot) {
      var p = new THREE.PlaneGeometry(0.76, 0.76);
      p.rotateY(slot.ry);
      p.translate(slot.x, slot.y, slot.z);
      logoParts.push(toCompatiblePart(p, true));
    });
    var mergedLogoGeo = mergeGeometries(logoParts, true);

    deckTextures.map.anisotropy = maxAnisotropy;
    deckTextures.bumpMap.anisotropy = maxAnisotropy;
    bodyMicroTex.anisotropy = maxAnisotropy;
    logoResult.tex.anisotropy = maxAnisotropy;
    if (!renderer.capabilities.isWebGL2) {
      logoResult.tex.minFilter = THREE.LinearFilter;
      logoResult.tex.generateMipmaps = false;
    }

    var hitProxyGeo = new THREE.BoxGeometry(CRATE_W + 0.06, CRATE_H + 0.04, CRATE_D + 0.14);
    hitProxyGeo.translate(0, CRATE_CENTER_Y, 0);
    var palletHitProxyGeo = new THREE.BoxGeometry(
      PALLET_W + 0.04,
      PALLET_H + 0.02,
      PALLET_D + 0.04,
    );
    palletHitProxyGeo.translate(0, PALLET_BASE_Y + PALLET_H / 2, 0);

    state.shared = {
      maxAnisotropy: maxAnisotropy,
      // Геометрии стального смарт-паллета
      palletChassisGeo: pallet.chassisGeo,
      palletDeckGeo: pallet.deckGeo,
      palletSteelGeo: pallet.steelTrimGeo,
      palletBrandGeo: pallet.brandRailGeo,
      palletHitProxyGeo: palletHitProxyGeo,
      // Геометрии открывающегося карго-бокса (и слитые закрытые для минимума draw calls)
      tubGeo: crate.tubGeo,
      lidGeo: crate.lidGeo,
      closedBodyGeo: crate.closedBodyGeo,
      closedStrapsGeo: crate.closedStrapsGeo,
      closedHardwareGeo: crate.closedHardwareGeo,
      interiorFoamGeo: crate.interiorFoamGeo,
      interiorLidFoamGeo: crate.interiorLidFoamGeo,
      interiorCasesGeo: crate.interiorCasesGeo,
      interiorCasesHwGeo: crate.interiorCasesHwGeo,
      tubHardwareGeo: crate.tubHardwareGeo,
      lidHardwareGeo: crate.lidHardwareGeo,
      lidLatchesGeo: crate.lidLatchesGeo,
      tubStrapsGeo: crate.tubStrapsGeo,
      lidStrapsGeo: crate.lidStrapsGeo,
      hitProxyGeo: hitProxyGeo,
      logoGeo: mergedLogoGeo,
      // Безель и экран ужаты пропорционально (aspect 1.6 сохранён): вокруг экрана
      // читается синий корпус и обе стропы. Винты ниже пересчитаны под эти габариты.
      bezelGeo: new THREE.RoundedBoxGeometry(1.54, 0.98, 0.065, 3, 0.04),
      screenGeo: new THREE.PlaneGeometry(1.44, 0.9),
      ledGeo: new THREE.PlaneGeometry(0.54, 0.015),
      screwGeo: new THREE.CylinderGeometry(0.013, 0.013, 0.012, 10),
      hitProxyMat: new THREE.MeshBasicMaterial({ visible: false }),
      shadowPlaneGeo: (function () {
        var g = new THREE.PlaneGeometry(3.6, 2.7);
        g.rotateX(-Math.PI / 2);
        return g;
      })(),
      // Текстуры
      deckTex: deckTextures.map,
      deckBumpTex: deckTextures.bumpMap,
      bodyMicroTex: bodyMicroTex,
      logoTex: logoResult.tex,
      repaintLogoTex: logoResult.repaint,
      shadowTex: shadowTex,
      // Материалы паллета и фурнитуры (калиброваны под свет гитхаба без пересветов)
      palletChassisMat: new THREE.MeshStandardMaterial({
        color: 0x2c333e,
        roughness: 0.42,
        metalness: 0.72,
        envMapIntensity: 0.62,
      }),
      palletDeckMat: new THREE.MeshStandardMaterial({
        map: deckTextures.map,
        bumpMap: deckTextures.bumpMap,
        bumpScale: 0.022,
        color: 0x4b5565,
        roughness: 0.38,
        metalness: 0.78,
        envMapIntensity: 0.72,
      }),
      palletBrandMat: new THREE.MeshLambertMaterial({
        color: new THREE.Color(BRAND_BLUE),
      }),
      hardwareMat: lowDetail
        ? new THREE.MeshPhongMaterial({
            color: 0x8c96a6,
            specular: 0xd0d9e6,
            shininess: 64,
          })
        : new THREE.MeshStandardMaterial({
            color: 0x8c96a6,
            roughness: 0.34,
            metalness: 0.78,
            envMapIntensity: 0.78,
          }),
      strapMat: new THREE.MeshLambertMaterial({
        color: 0x22262f,
      }),
      // EVA-ложемент под открытой крышкой: глубокий графит вместо почти чёрного,
      // та же микротекстура полимера как bump — грани и объём читаются в тени.
      foamMat: new THREE.MeshStandardMaterial({
        color: 0x252b36,
        bumpMap: bodyMicroTex,
        bumpScale: 0.012,
        roughness: 0.9,
        metalness: 0.04,
        envMapIntensity: 0.3,
      }),
      casesMat: new THREE.MeshPhongMaterial({
        color: 0x2f3a4d,
        specular: 0x4b5a72,
        shininess: 32,
      }),
      logoMat: new THREE.MeshLambertMaterial({
        map: logoResult.tex,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      bezelMat: new THREE.MeshPhongMaterial({
        color: 0x141519,
        specular: 0x353b46,
        shininess: 28,
      }),
      screwMat: new THREE.MeshPhongMaterial({
        color: 0x2a2c31,
        specular: 0x9aa4b2,
        shininess: 72,
      }),
      shadowMat: new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        fog: false,
      }),
    };
    if (lowDetail) {
      state.shared.foamMat.bumpMap = null;
      state.shared.palletDeckMat.bumpMap = null;
    }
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
      item[fields.deliveryDate],
      item[fields.deliveryPlace],
      fields.deliveryArrived ? item[fields.deliveryArrived] : '',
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
      // Множества shared-геометрий/материалов считаем один раз и кэшируем на shared:
      // раньше Object.keys+map+filter+indexOf повторялись на каждую удаляемую кассету.
      var shared = state.shared || {};
      if (!shared._geoSet || !shared._matSet || !shared._texSet) {
        shared._geoSet = new Set();
        shared._matSet = new Set();
        shared._texSet = new Set();
        Object.keys(shared).forEach(function (k) {
          var v = shared[k];
          if (v && v.isBufferGeometry) shared._geoSet.add(v);
          if (v && v.isMaterial) shared._matSet.add(v);
          if (v && v.isTexture) shared._texSet.add(v);
        });
      }
      var sharedGeos = shared._geoSet;
      var sharedMats = shared._matSet;
      var sharedTexs = shared._texSet;
      cassette.group.traverse(function (child) {
        if (child.geometry && !sharedGeos.has(child.geometry)) {
          child.geometry.dispose();
        }
        if (child.material && !sharedMats.has(child.material)) {
          // Клоны материалов кассеты делят общие текстуры (логотип, микротекстура):
          // их не диспоузим, иначе текстура пропадёт у живых кассет.
          if (child.material.map && !sharedTexs.has(child.material.map))
            child.material.map.dispose();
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
        var nextStageId = String(item.stageId || '');
        var stageChanged =
          cassette.lastStageId !== undefined &&
          cassette.lastStageId !== '' &&
          cassette.lastStageId !== nextStageId;
        cassette.lastStageId = nextStageId;
        var nextMeta =
          window.NovaData && window.NovaData.getNovaStageMeta
            ? window.NovaData.getNovaStageMeta(item)
            : null;
        if (nextMeta && nextMeta.color) cassette.ledColor = nextMeta.color;
        if (typeof urgencyLevelFor === 'function') cassette.ledUrgency = urgencyLevelFor(item);
        cassette.ledDirty = true;
        if (stageChanged && typeof triggerLedWave === 'function') {
          triggerLedWave(cassette, cassette.ledColor, 0.65);
        }
        if (cassette.group && !cassette.group.visible) {
          cassette.screenDirty = true;
        } else {
          cassette.screenDirty = false;
          updateScreen(cassette, item, screenIntentFor(cassette.id));
        }
      }
    });

    if (!Array.isArray(state.cassetteList)) state.cassetteList = [];
    state.cassetteList.length = 0;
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

    // Единый фирменный тёмно-синий цвет бокса #003594 (непрозрачный, без заливки цветом стадии).
    // Материал свой у каждой кассеты (нужен покадровый оттенок по глубине), а микротекстура
    // полимера одна на всех: roughness карты ~0.52 × roughness 0.88 ≈ прежние 0.48.
    var bodyMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(BRAND_BLUE),
      bumpMap: s.bodyMicroTex,
      bumpScale: 0.005,
      roughnessMap: s.bodyMicroTex,
      roughness: 0.88,
      metalness: 0.22,
      envMapIntensity: 0.52,
      // transparent с opacity 1: сосед гаснет по opacity у границы диапазона
      // (slotFadeOpacity), а не исчезает скачком; на 1 рендер не отличается.
      transparent: true,
    });
    // На low/software убираем derivative bumpMap и roughnessMap ради высокой частоты кадров.
    if (q.lowDetailGeo) {
      bodyMat.bumpMap = null;
      bodyMat.roughnessMap = null;
      bodyMat.roughness = 0.46;
    }

    // Клоны общих материалов на кассету: общие экземпляры нельзя гаснуть по
    // одному (затухнет всё сразу). Клоны делят геометрии/текстуры и программу,
    // лишняя память — только uniform-ы материалов видимых кассет.
    var foamMat = s.foamMat.clone();
    var casesMat = s.casesMat.clone();
    var strapMat = s.strapMat.clone();
    var hardwareMat = s.hardwareMat.clone();
    var logoMat = s.logoMat.clone();
    var bezelMat = s.bezelMat.clone();
    var screwMat = s.screwMat.clone();
    [foamMat, casesMat, strapMat, hardwareMat, logoMat, bezelMat, screwMat].forEach(function (m) {
      m.transparent = true;
    });

    var shadowMeshes = [];
    var addMesh = function (geo, mat, parent, cast, isDynamic) {
      var mesh = new THREE.Mesh(geo, mat);
      var canCast = cast === true && q.shadows;
      mesh.castShadow = false;
      // receiveShadow у кассет выключен: тени принимает пол и палуба паллета,
      // что экономит ~40% фрагментной нагрузки без потери приземлённости.
      mesh.receiveShadow = false;
      mesh.userData.requestId = id;
      if (canCast) shadowMeshes.push(mesh);
      (parent || group).add(mesh);
      if (!isDynamic) freezeStaticMatrix(mesh);
      return mesh;
    };

    // Невидимый hit-proxy (12 треугольников вместо ~15 000): raycast на pointermove/click
    // работает в ~1000 раз быстрее на CPU и не даёт 0 draw calls (material.visible = false).
    var hitProxy = new THREE.Mesh(s.hitProxyGeo, s.hitProxyMat);
    hitProxy.userData.requestId = id;
    group.add(hitProxy);
    freezeStaticMatrix(hitProxy);

    // 1. Закрытый объединённый корпус (3 draw call вместо 7; тень отбрасывает только силуэт корпуса).
    var closedGroup = new THREE.Group();
    closedGroup.userData.requestId = id;
    addMesh(s.closedBodyGeo, bodyMat, closedGroup, true);
    addMesh(s.closedStrapsGeo, strapMat, closedGroup, false);
    addMesh(s.closedHardwareGeo, hardwareMat, closedGroup, false);
    group.add(closedGroup);
    freezeStaticMatrix(closedGroup);

    // 2. Раздельный корпус с откидной крышкой и интерьером (включается только при открытии в #modal-view).
    var openGroup = new THREE.Group();
    openGroup.userData.requestId = id;
    openGroup.visible = false;
    addMesh(s.tubGeo, bodyMat, openGroup, true);
    var interiorFoam = addMesh(s.interiorFoamGeo, foamMat, openGroup, false);
    var interiorCases = addMesh(s.interiorCasesGeo, casesMat, openGroup, false, true);
    var interiorCasesHw = addMesh(s.interiorCasesHwGeo, hardwareMat, openGroup, false, true);
    interiorFoam.visible = false;
    interiorCases.visible = false;
    interiorCasesHw.visible = false;
    addMesh(s.tubStrapsGeo, strapMat, openGroup, false);
    addMesh(s.tubHardwareGeo, hardwareMat, openGroup, false);

    // Откидная верхняя крышка на задней петлевой оси + отдельные скобы защёлок
    var lidPivot = new THREE.Group();
    lidPivot.position.set(0, CRATE_TUB_TOP_Y, LID_HINGE_Z);
    lidPivot.userData.requestId = id;
    addMesh(s.lidGeo, bodyMat, lidPivot, true);
    var interiorLidFoam = addMesh(s.interiorLidFoamGeo, foamMat, lidPivot, false);
    interiorLidFoam.visible = false;
    addMesh(s.lidStrapsGeo, strapMat, lidPivot, false);
    addMesh(s.lidHardwareGeo, hardwareMat, lidPivot, false);

    var latchPivot = new THREE.Group();
    latchPivot.position.set(0, 0.068, -LID_HINGE_Z * 2 + 0.012);
    latchPivot.userData.requestId = id;
    addMesh(s.lidLatchesGeo, hardwareMat, latchPivot, false);
    lidPivot.add(latchPivot);
    openGroup.add(lidPivot);
    group.add(openGroup);
    freezeStaticMatrix(openGroup);

    // 3. Объединённый меш 3 индустриальных шильдов «Альтернатива» (правая, левая, задняя стенки)
    var logos = new THREE.Mesh(s.logoGeo, logoMat);
    logos.userData.requestId = id;
    group.add(logos);
    freezeStaticMatrix(logos);

    // 4. Фронтальная OLED-рамка, аппаратный LED-индикатор стадии и цифровой экран
    var bezel = new THREE.Mesh(s.bezelGeo, bezelMat);
    bezel.position.set(0, SCREEN_CENTER_Y, front + 0.038);
    bezel.userData.requestId = id;
    group.add(bezel);
    freezeStaticMatrix(bezel);

    var stageMeta =
      window.NovaData && window.NovaData.getNovaStageMeta
        ? window.NovaData.getNovaStageMeta(item)
        : { color: '#B0B2B5' };
    var ledColor = (stageMeta && stageMeta.color) || '#B0B2B5';
    var ledUrgency = urgencyLevelFor(item);
    var ledCanvas = document.createElement('canvas');
    ledCanvas.width = 64;
    ledCanvas.height = 8;
    drawLedCanvas(ledCanvas, ledColor, ledUrgency, 1, 1, ledColor);
    var ledTex = new THREE.CanvasTexture(ledCanvas);
    ledTex.colorSpace = THREE.SRGBColorSpace;
    ledTex.minFilter = THREE.LinearFilter;
    ledTex.magFilter = THREE.LinearFilter;
    ledTex.generateMipmaps = false;
    ledTex.needsUpdate = true;
    var ledMat = new THREE.MeshBasicMaterial({
      map: ledTex,
      toneMapped: false,
      transparent: true,
    });
    var led = new THREE.Mesh(s.ledGeo, ledMat);
    led.position.set(0, SCREEN_CENTER_Y + 0.468, front + 0.073);
    led.userData.requestId = id;
    group.add(led);
    freezeStaticMatrix(led);

    var screwStartIdx = group.children.length;
    if (q.screws) {
      [-1, 1].forEach(function (sx) {
        [-1, 1].forEach(function (sy) {
          var screw = new THREE.Mesh(s.screwGeo, screwMat);
          screw.rotation.x = Math.PI / 2;
          // Под новый безель 1.54×0.98 и экран 1.44×0.90: винты по центрам боковых
          // полос безеля (±0.74 при полуширине экрана 0.72) и ±0.45 по высоте —
          // снаружи экрана, внутри скруглённого угла безеля (радиус 0.0325).
          screw.position.set(sx * 0.74, SCREEN_CENTER_Y + sy * 0.45, front + 0.068);
          group.add(screw);
        });
      });
    }
    var screwMeshes = group.children.slice(screwStartIdx);
    for (var sw = 0; sw < screwMeshes.length; sw += 1) {
      freezeStaticMatrix(screwMeshes[sw]);
      screwMeshes[sw].visible = false;
    }

    var isInitiallyActive = String(id) === activeId();
    var screenCanvas = document.createElement('canvas');
    // Для скрытых за пределами карусели закупок держим заглушку 1×1 (4 байта вместо 2.6 МБ)
    // и выделяем полный буфер в updateScreen только при первом появлении в кадре.
    if (isInitiallyActive) {
      screenCanvas.width = q.screenW;
      screenCanvas.height = Math.round((q.screenW * SCREEN_H) / SCREEN_W);
      drawScreenCanvas(screenCanvas, item, '');
    } else {
      screenCanvas.width = 1;
      screenCanvas.height = 1;
    }
    var screenTex = new THREE.CanvasTexture(screenCanvas);
    screenTex.colorSpace = THREE.SRGBColorSpace;
    screenTex.anisotropy = s.maxAnisotropy;
    var canMipmap = state.renderer && state.renderer.capabilities.isWebGL2;
    screenTex.minFilter = canMipmap ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    screenTex.magFilter = THREE.LinearFilter;
    screenTex.generateMipmaps = canMipmap;
    if (isInitiallyActive) screenTex.needsUpdate = true;

    var screenMat = new THREE.MeshBasicMaterial({
      map: screenTex,
      toneMapped: false,
      transparent: true,
    });
    var screen = new THREE.Mesh(s.screenGeo, screenMat);
    screen.position.set(0, SCREEN_CENTER_Y, front + 0.072);
    screen.userData.requestId = id;
    group.add(screen);
    freezeStaticMatrix(screen);

    // Клон тени: пятно под кассетой гаснет вместе с ней, а не появляется скачком.
    var shadowMat = s.shadowMat.clone();
    var shadow = new THREE.Mesh(s.shadowPlaneGeo, shadowMat);
    shadow.position.set(0, PALLET_BASE_Y * HERO_SCALE - 0.004, 0);
    shadow.raycast = function () {};

    return {
      id: id,
      group: group,
      closedGroup: closedGroup,
      openGroup: openGroup,
      screwMeshes: screwMeshes,
      screwsVisible: false,
      hitProxy: hitProxy,
      shadow: shadow,
      lidPivot: lidPivot,
      latchPivot: latchPivot,
      interiorFoam: interiorFoam,
      interiorCases: interiorCases,
      interiorCasesHw: interiorCasesHw,
      interiorLidFoam: interiorLidFoam,
      shadowMeshes: shadowMeshes,
      shadowCaster: false,
      bodyMat: bodyMat,
      ledMat: ledMat,
      ledTex: ledTex,
      ledCanvas: ledCanvas,
      ledColor: ledColor,
      ledUrgency: ledUrgency,
      ledWaveT: 1,
      ledWaveDur: 0.65,
      ledWaveColor: ledColor,
      ledDirty: false,
      lastLedGlow: -1,
      lastStageId: String(item.stageId || ''),
      screenMat: screenMat,
      shadowMat: shadowMat,
      // Все материалы кассеты, чья opacity следует за slotFadeOpacity в tick.
      fadeMats: [
        bodyMat,
        foamMat,
        casesMat,
        strapMat,
        hardwareMat,
        logoMat,
        bezelMat,
        screwMat,
        ledMat,
        screenMat,
      ],
      // -1 гарантирует, что на первом кадре applySlotFade переведёт видимый бокс
      // в непрозрачный opaque pass (transparent=false, depthWrite=true) для early-Z.
      lastFadeOpacity: -1,
      screenTex: screenTex,
      screenCanvas: screenCanvas,
      screenDirty: !isInitiallyActive,
      targetColor: new THREE.Color(BRAND_BLUE),
      dimColor: new THREE.Color(BRAND_BLUE).multiplyScalar(0.76),
      signature: requestSignature(item),
      screenCacheKey: isInitiallyActive ? screenCacheKeyFor(item, '') : '',
      hoverT: 0,
      spawnT: state.carouselPos < 0 ? 1 : 0,
      lastGlow: -1,
      currentX: 0,
      currentY: 0,
      currentZ: 0,
      currentScale: 1,
      currentRotY: 0,
      slotVisible: false,
      placed: false,
    };
  }

  function screenMirrorTextFor(item) {
    if (!item) return '';
    var meta = window.NovaData
      ? window.NovaData.getNovaStageMeta(item)
      : { code: '', label: 'Стадия', shortName: '' };
    var parts = ['Закупка №' + String(item.id)];
    var stageText = [meta.code, screenStageShortName(meta) || meta.label]
      .filter(Boolean)
      .join(' · ');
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

  // Ключ кэша OLED: данные + intent + просрочка + текущий локальный день.
  // Просрочка/день включены, потому что их меняет само время при тех же данных.
  function screenCacheKeyFor(item, intentKey) {
    var overdue = false;
    if (window.NovaData && typeof window.NovaData.isPurchaseOverdue === 'function') {
      overdue = !!window.NovaData.isPurchaseOverdue(item);
    } else if (
      typeof actualFields !== 'undefined' &&
      actualFields &&
      actualFields.deadlineZakup &&
      item[actualFields.deadlineZakup]
    ) {
      overdue = new Date(item[actualFields.deadlineZakup]).getTime() < Date.now();
    }
    var now = new Date();
    var day =
      now.getFullYear() +
      '-' +
      String(now.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(now.getDate()).padStart(2, '0');
    return (
      String(intentKey || '') +
      '\n' +
      requestSignature(item) +
      '\n' +
      (overdue ? 1 : 0) +
      '\n' +
      day
    );
  }

  function updateScreen(cassette, item, intentKey) {
    // Без изменения данных канвас не перерисовываем и текстуру в GPU не льём заново
    // (загрузка 1024×640 — главный повторяющийся расход: сбросы intent по соседям
    // и минутный refresh в tick раньше перерисовывали экран вхолостую).
    var cacheKey = screenCacheKeyFor(item, intentKey);
    if (cassette.screenCacheKey === cacheKey) {
      if (cassette.id === activeId()) queueScreenMirror(screenMirrorTextFor(item));
      return;
    }
    cassette.screenCacheKey = cacheKey;
    if (
      typeof state !== 'undefined' &&
      state &&
      state.config &&
      cassette.screenCanvas &&
      typeof cassette.screenCanvas.width === 'number' &&
      cassette.screenCanvas.width < state.config.screenW
    ) {
      cassette.screenCanvas.width = state.config.screenW;
      cassette.screenCanvas.height = Math.round((state.config.screenW * SCREEN_H) / SCREEN_W);
    }
    drawScreenCanvas(cassette.screenCanvas, item, intentKey);
    cassette.screenTex.needsUpdate = true;
    if (cassette.id === activeId()) queueScreenMirror(screenMirrorTextFor(item));
  }

  function setScreenIntent(intentKey) {
    clearTimeout(state.intentTimer);
    state.intentTimer = null;
    if (intentKey === state.intentKey) return;
    state.intentKey = intentKey;
    var active = activeSlide();
    if (!active || !state.cassetteMap) return;
    var id = String(active.dataset.id);
    var cassette = state.cassetteMap.get(id);
    var item = state.itemMap ? state.itemMap[id] : null;
    if (!cassette || !item) return;
    cassette.screenDirty = false;
    updateScreen(cassette, item, intentKey);
    requestFrame();
  }

  // Дебаунс hover-intent на кнопках дока: при быстром пролёте курсора по ряду кнопок
  // OLED не стробит и не заливает текстуру 1024×640 на каждую промежуточную кнопку.
  function scheduleHoverIntent() {
    clearTimeout(state.intentTimer);
    state.intentTimer = setTimeout(function () {
      state.intentTimer = null;
      if (state.disposed) return;
      setScreenIntent(effectiveIntent());
    }, 55);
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
    if (state.pagerCalEl) {
      listen(state.pagerCalEl, 'click', function () {
        if (
          typeof window !== 'undefined' &&
          window.NovaApp &&
          typeof window.NovaApp.toggleCalendarPopover === 'function'
        ) {
          window.NovaApp.toggleCalendarPopover(state.pagerCalEl);
        }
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
        state.pagerCalEl = existingStatus;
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
    var status = document.createElement('button');
    status.type = 'button';
    status.className = 'stage-pager__btn stage-pager__status';
    status.id = 'nova-stage-pager-status';
    status.setAttribute('aria-live', 'polite');
    status.setAttribute('aria-label', 'Календарь всех закупок');
    status.setAttribute('aria-expanded', 'false');
    status.title = 'Открыть календарь всех закупок';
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
    state.pagerCalEl = status;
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
    if (state.pagerCalEl) state.pagerCalEl.disabled = info.total === 0;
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

  var DOCK_TONE_CLASS = {
    approve: ' action-dock__btn--approve',
    info: ' action-dock__btn--info',
    rework: ' action-dock__btn--rework',
    reject: ' action-dock__btn--danger',
    stage: ' action-dock__btn--stage',
    'stage-quiet': ' action-dock__btn--warning',
  };

  var DOCK_ICON_TONE = {
    approve: 'approve',
    info: 'info',
    rework: 'rework',
    reject: 'reject',
    stage: 'stage',
    'stage-quiet': 'warning',
  };

  function intentFor(btn) {
    var dock = btn.getAttribute('data-dock');
    if (dock === 'invoice') return 'invoice';
    if (dock === 'spin') return 'spin';
    if (dock === 'details') return 'details';
    var key = btn.getAttribute('data-action-key') || '';
    if (key === 'approve_terms' || key === 'process_invoice' || key === 'compare_select')
      return 'approve';
    if (key === 'send_to_rework' || key === 'correct') return 'rework';
    if (key.indexOf('reject') === 0) return 'reject';
    if (key === 'invoice') return 'invoice';
    if (
      key === 'fill' ||
      key === 'upload_invoice' ||
      key === 'confirm_receipt' ||
      key === 'mark_delivery_arrived' ||
      key === 'manage_delivery'
    )
      return 'stage';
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
    var adminActions = Array.prototype.slice.call(
      card.querySelectorAll(
        '.purchase-card__actions-admin .action-icon-btn:not(.row-menu__trigger), .purchase-card__actions-admin .pm-menu__item',
      ),
    );
    // Единая модель действий (NovaData): тот же набор, порядок и тона,
    // что показывает drawer. «Детали» док добавляет сам — drawer и есть детали.
    var activeStage =
      activeItem && typeof spStages !== 'undefined' ? spStages[activeItem.stageId] : null;
    var activeStageName = String((activeStage && activeStage.name) || '')
      .toLowerCase()
      .replace(/ё/g, 'е');
    var flags = {};
    if (
      activeItem &&
      typeof purchaseActionFlags === 'function' &&
      typeof buildRulesContext === 'function'
    ) {
      flags = purchaseActionFlags(
        activeItem,
        buildRulesContext(typeof activeTab !== 'undefined' ? activeTab : ''),
      );
    }
    var comparison = null;
    if (activeItem && typeof readSupplierComparisonForRender === 'function') {
      comparison = readSupplierComparisonForRender(activeItem);
    }
    var canSeeInvoice = !(
      typeof activeTab !== 'undefined' &&
      activeTab === 'all' &&
      currentRole !== 'admin' &&
      currentRole !== 'econ'
    );
    var nova = window.NovaData || {};
    var actions =
      activeItem && typeof nova.buildPurchaseActions === 'function'
        ? nova.buildPurchaseActions(activeItem, {
            flags: flags,
            role: typeof currentRole !== 'undefined' ? currentRole : '',
            dataSent:
              activeItem && typeof isDataAlreadySent === 'function'
                ? isDataAlreadySent(activeItem, activeStageName)
                : false,
            invoiceApproved:
              activeItem && typeof isInvoiceApproved === 'function'
                ? isInvoiceApproved(activeItem)
                : false,
            comparisonRequested:
              activeItem && typeof isSupplierComparisonRequested === 'function'
                ? isSupplierComparisonRequested(activeItem)
                : false,
            comparisonSaved:
              activeItem && typeof hasSavedSupplierComparison === 'function'
                ? hasSavedSupplierComparison(activeItem)
                : false,
            comparisonStatus: comparison ? comparison.status : '',
            invoiceUrl:
              typeof nova.purchaseInvoiceUrl === 'function'
                ? nova.purchaseInvoiceUrl(activeItem, activeStageName, canSeeInvoice)
                : '',
          })
        : [];
    var split =
      typeof nova.splitPurchaseActions === 'function'
        ? nova.splitPurchaseActions(actions)
        : { primaryKey: '', inline: actions, overflow: [] };
    var dockButton = function (action, slot, inMenu) {
      var iconTone = DOCK_ICON_TONE[action.tone] || 'info';
      var titleAttr = action.title ? ' title="' + escapeHtml(action.title) + '"' : '';
      return (
        '<button class="action-dock__btn' +
        (DOCK_TONE_CLASS[action.tone] || ' action-dock__btn--info') +
        '" type="button" data-dock="' +
        slot +
        '" data-action-key="' +
        escapeHtml(action.key) +
        '"' +
        titleAttr +
        (inMenu ? ' role="menuitem"' : '') +
        (action.disabled
          ? ' disabled'
          : ' onclick="event.stopPropagation();' + action.onclick + '"') +
        '>' +
        window.NovaIcons.icon(action.icon, 14, 'action-dock__icon action-dock__icon--' + iconTone) +
        escapeHtml(action.label) +
        '</button>'
      );
    };
    var dockMenuButton = function (action) {
      var toneClass =
        action.tone === 'reject' ? ' is-danger' : action.tone === 'info' ? ' is-info' : '';
      var titleAttr = action.title ? ' title="' + escapeHtml(action.title) + '"' : '';
      return (
        '<button class="pm-menu__item' +
        toneClass +
        '" type="button" role="menuitem" data-dock="other" data-action-key="' +
        escapeHtml(action.key) +
        '"' +
        titleAttr +
        (action.disabled
          ? ' disabled'
          : ' onclick="event.stopPropagation();' + action.onclick + '"') +
        '>' +
        window.NovaIcons.icon(action.icon, 14) +
        '<span>' +
        escapeHtml(action.label) +
        '</span></button>'
      );
    };
    var slotFor = function (action) {
      return typeof nova.purchaseActionSlot === 'function'
        ? nova.purchaseActionSlot(action, split.primaryKey)
        : 'other';
    };
    var mainButtons = split.inline.map(function (action) {
      return dockButton(action, slotFor(action), false);
    });
    var overflowButtons = split.overflow.map(function (action) {
      return dockMenuButton(action);
    });

    var adminButtons = [];
    adminActions.forEach(function (b, i) {
      var adminLabel =
        b.getAttribute('aria-label') || b.title || (b.textContent || '').trim() || 'Действие';
      var isDelete =
        b.classList && (b.classList.contains('delete') || b.classList.contains('is-danger'));
      var isInfo = b.classList && (b.classList.contains('info') || b.classList.contains('is-info'));
      var svgEl = b.querySelector('svg');
      var iconHtml = svgEl ? svgEl.outerHTML : '';
      adminButtons.push(
        '<button class="pm-menu__item' +
          (isDelete ? ' is-danger' : isInfo ? ' is-info' : '') +
          '" type="button" role="menuitem" data-admin="' +
          i +
          '" title="' +
          escapeHtml(adminLabel) +
          '" aria-label="' +
          escapeHtml(adminLabel) +
          '"' +
          (b.disabled ? ' disabled aria-disabled="true"' : '') +
          '>' +
          iconHtml +
          '<span>' +
          escapeHtml(adminLabel) +
          '</span></button>',
      );
    });
    var adminMenuHtml =
      overflowButtons.length || adminButtons.length
        ? '<div class="action-dock__admin"><div class="row-menu"><button type="button" class="action-dock__btn action-dock__btn--icon row-menu__trigger" aria-haspopup="menu" aria-expanded="false" aria-label="Дополнительные действия" title="Дополнительные действия" onclick="event.stopPropagation()"><svg viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg></button><div class="row-menu__list action-dock__menu-list" role="menu" hidden>' +
          overflowButtons.join('') +
          adminButtons.join('') +
          '</div></div></div>'
        : '';

    var utilityButtons = [
      '<button class="action-dock__btn" type="button" data-dock="details">' +
        window.NovaIcons.icon('panel-right', 14) +
        'Детали</button>',
    ];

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

    dock.querySelectorAll('[data-dock="details"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (typeof openViewModal === 'function') openViewModal(id);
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
        scheduleHoverIntent();
      });
      btn.addEventListener('pointerleave', function () {
        if (state.hoverEl === btn) state.hoverEl = null;
        scheduleHoverIntent();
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
    if (!Number.isFinite(state.spinTarget)) {
      state.spinTarget = state.spinYaw + (state.spinVelocity || 0);
    }
    // Цель накапливается: повторный клик ставит ещё один полный оборот в очередь,
    // а не перезаписывает остаток скорости посреди вращения.
    state.spinTarget += Math.PI * 2;
    state.spinVelocity = state.spinTarget - state.spinYaw;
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
    state.baseRatio = ratio;
    state.adaptiveRatio = ratio;
    state.emaDelta = 0;
    state.adaptFrames = 0;
    state.renderer.setPixelRatio(ratio);

    state.renderer.setSize(w, h, false);
    requestFrame();
  }

  function computeCameraZ(w, h) {
    var aspect = Math.max(0.55, w / Math.max(1, h));
    // На невысоких экранах ноутбуков чуть отодвигаем камеру, чтобы контейнер не упирался в пейджер и док.
    var shortBoost = h > 0 && h < 380 ? Math.min(0.45, ((380 - h) / 160) * 0.45) : 0;
    var baseZ = 6.76 + shortBoost;
    if (aspect < 1.35) return baseZ * Math.min(1.65, 1.35 / aspect);
    return baseZ;
  }

  // ── Ввод ──────────────────────────────────────────────

  function onPointerMove(event) {
    var canvas = state.domEl;
    if (!canvas) return;
    if (state.activePointerId !== null && event.pointerId !== state.activePointerId) return;
    var rect = canvas.getBoundingClientRect();
    var nx = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1));
    var ny = Math.max(-1, Math.min(1, -((event.clientY - rect.top) / rect.height) * 2 + 1));

    if (state.isDragging) {
      state.pointer.x = nx;
      state.pointer.y = ny;
      var dx = event.clientX - state.dragStartX;
      var dy = event.clientY - state.dragStartY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) state.dragMoved = true;
      state.userDragYaw = state.dragRotY + dx * 0.008;
      state.userDragPitch = Math.max(-0.36, Math.min(0.36, state.dragRotX + dy * 0.005));
      requestFrame();
    } else {
      var useParallax = !!(state.config && state.config.parallax && !state.reducedMotion);
      if (
        useParallax &&
        (Math.abs(nx - state.pointer.x) > 0.008 || Math.abs(ny - state.pointer.y) > 0.008)
      ) {
        state.pointer.x = nx;
        state.pointer.y = ny;
        requestFrame();
      }
      var now = performance.now();
      if (now - state.lastHoverCheck > 60) {
        state.lastHoverCheck = now;
        _vec2.set(nx, ny);
        state.raycaster.setFromCamera(_vec2, state.camera);
        // Raycast только по 12-треугольным hitProxy (без рекурсии) — ~1000× быстрее на CPU.
        var hits = state.raycaster.intersectObjects(state.raycastList, false);
        canvas.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
        // Hover только для неактивной видимой кассеты (боковой бокс): активная
        // и паллета под ней дают пустой hover, tick сам погасит hoverT в idle.
        var hoverId = '';
        if (hits.length) {
          var hitObj = hits[0].object;
          while (hitObj && !hitObj.userData.requestId) hitObj = hitObj.parent;
          if (hitObj) hoverId = String(hitObj.userData.requestId);
        }
        var nextHoverId = hoverId && hoverId !== activeId() ? hoverId : '';
        if (nextHoverId !== state.hoverCassetteId) {
          state.hoverCassetteId = nextHoverId;
          requestFrame();
        }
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
    var hits = state.raycaster.intersectObjects(state.raycastList, false);
    if (!hits.length) return;
    var obj = hits[0].object;
    while (obj && !obj.userData.requestId) obj = obj.parent;
    if (!obj) return;
    var clickedId = String(obj.userData.requestId);
    var isActiveBox = clickedId === activeId();
    state.userDragYaw = 0;
    state.userDragPitch = 0;
    state.hoverCassetteId = '';
    if (isActiveBox) {
      if (typeof openViewModal === 'function') openViewModal(clickedId);
    } else {
      activateSlide(clickedId);
    }
    requestFrame();
  }

  function onPointerCancel(event) {
    if (state.activePointerId !== null && event.pointerId !== state.activePointerId) return;
    state.activePointerId = null;
    state.isDragging = false;
    state.dragMoved = false;
  }

  function onModalKeyDown(event) {
    if (event.defaultPrevented) return;
    var tag = String((event.target && event.target.tagName) || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    var viewOpen = document.getElementById('modal-view');
    if (viewOpen && viewOpen.style.display === 'flex') {
      if (event.key === 'ArrowLeft' && window.viewShiftPurchase) window.viewShiftPurchase(-1);
      if (event.key === 'ArrowRight' && window.viewShiftPurchase) window.viewShiftPurchase(1);
    }
  }

  function onKeyDown(event) {
    if (event.defaultPrevented) return;
    var tag = String((event.target && event.target.tagName) || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    var viewOpen = document.getElementById('modal-view');
    if (viewOpen && viewOpen.style.display === 'flex') return;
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
        if (state.shared.bodyMicroTex) state.shared.bodyMicroTex.needsUpdate = true;
        if (state.shared.logoTex) state.shared.logoTex.needsUpdate = true;
      }
      resume();
    });
    listen(canvas, 'pointerleave', function () {
      state.pointer.x = 0;
      state.pointer.y = 0;
      state.hoverCassetteId = '';
      requestFrame();
    });
  }

  // ── Анимация ─────────────────────────────────────────

  function afterDraw(cb) {
    var gl = state.renderer.getContext();
    if (!gl || !gl.fenceSync) {
      state.timeoutId = window.setTimeout(cb, 24);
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
        state.timeoutId = window.setTimeout(poll, 4);
      } else {
        if (sync) gl.deleteSync(sync);
        state.fenceSync = null;
        state.timeoutId = window.setTimeout(cb, 24);
      }
    };
    state.timeoutId = window.setTimeout(poll, 4);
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

  // ── Непрерывная карусель: чистые helpers (тестируются без DOM/WebGL) ──

  // Ближайший представитель индекса idx к непрерывной позиции pos:
  // отличается от idx на целое число периодов, поэтому offset не телепортируется на шве.
  function nearestRepIndex(idx, pos, length) {
    if (!length || length <= 0) return idx;
    return idx + length * Math.round((pos - idx) / length);
  }

  function wrappedCarouselOffset(idx, pos, length) {
    if (!length || length <= 0) return 0;
    return nearestRepIndex(idx, pos, length) - pos;
  }

  function carouselTargetRep(activeIdx, pos, length, stepDir) {
    if (!length || length <= 0) return activeIdx;
    var target = nearestRepIndex(activeIdx, pos, length);
    // N=2: оба представителя равноудалены на половине периода, направление берём у стрелки.
    if (length === 2 && stepDir) {
      var dir = stepDir > 0 ? 1 : -1;
      var tieDiff = target - pos;
      if (Math.abs(Math.abs(tieDiff) - 1) < 0.05 && tieDiff * dir < 0) {
        return pos + dir;
      }
    }
    return target;
  }

  // Один шаг damp к ближайшему представителю активного индекса.
  // carouselPos хранится непрерывно (без % N каждый кадр); в канонический диапазон
  // приводится только в покое, где сдвиг на k*N не меняет ни одного offset.
  function stepCarouselPos(pos, activeIdx, length, dampValue, stepDir) {
    if (!length || length <= 0) {
      return { pos: pos, target: activeIdx, moving: false, settled: true };
    }
    var target = carouselTargetRep(activeIdx, pos, length, stepDir);
    var diff = target - pos;
    if (Math.abs(diff) <= 0.0008) {
      var canonical = ((target % length) + length) % length;
      return { pos: canonical, target: target, moving: false, settled: true };
    }
    return { pos: pos + diff * dampValue, target: target, moving: true, settled: false };
  }

  // Смена длины списка: ближайший представитель активного индекса в новой длине,
  // а не снап всей карусели в канонический индекс.
  function remappedCarouselPos(pos, activeIdx, length) {
    if (!length || length <= 0) return -1;
    if (!Number.isFinite(pos) || pos < 0) return activeIdx;
    return nearestRepIndex(activeIdx, pos, length);
  }

  // Затухание кассеты по глубине слота: 1 при absOffset <= visibleRange,
  // 0 при absOffset >= visibleRange + FADE_SPAN, между — smoothstep.
  // Видимость в tick выводится из opacity > 0: кассета гаснет в ноль до
  // скрытия и появляется из нуля, поэтому прежний «поп» на границе
  // гистерезиса (показ на 2.15 / скрытие на 2.45) исчезает без мёртвой зоны:
  // carouselPos идёт к цели монотонно и не осциллирует вокруг порога.
  function slotFadeOpacity(absOffset, visibleRange, fadeSpan) {
    if (!Number.isFinite(absOffset)) return 0;
    var span = fadeSpan > 0 ? fadeSpan : 0.45;
    var t = (Math.abs(absOffset) - visibleRange) / span;
    if (t <= 0) return 1;
    if (t >= 1) return 0;
    return 1 - t * t * (3 - 2 * t);
  }

  // Применяет затухание ко всем материалам кассеты; значение без изменений
  // не трогает, на границах снапится точно в 0/1 — в покое цикл доходит до idle.
  // depthWrite всегда true: составной карго-бокс не просвечивает задними углами при фейде.
  function applySlotFade(cassette, fade) {
    var snapped = fade <= 0 ? 0 : fade >= 1 ? 1 : fade;
    if (cassette.lastFadeOpacity === snapped) return false;
    cassette.lastFadeOpacity = snapped;
    var solid = snapped >= 1;
    for (var i = 0; i < cassette.fadeMats.length; i += 1) {
      cassette.fadeMats[i].opacity = snapped;
      cassette.fadeMats[i].transparent = !solid;
      cassette.fadeMats[i].depthWrite = true;
    }
    if (cassette.shadowMat) cassette.shadowMat.opacity = snapped * 0.78;
    return true;
  }

  function detailAllowsVisible(detailOpen, heroWeight, absOffset) {
    return !detailOpen || heroWeight > 0.5 || absOffset < 0.5;
  }

  // Поза кассеты: первый кадр после спавна — снап в слот, дальше damp к цели.
  // Вызывается и для скрытых кассет; вызывающий учитывает возврат в moving
  // только для видимых, поэтому скрытая поза не держит цикл в «грязном» состоянии.
  function advanceCassettePose(
    cassette,
    targetX,
    targetY,
    targetZ,
    targetScale,
    targetRotY,
    dampValue,
  ) {
    if (!cassette.placed) {
      cassette.currentX = targetX;
      cassette.currentY = targetY;
      cassette.currentZ = targetZ;
      cassette.currentScale = targetScale;
      cassette.currentRotY = targetRotY;
      cassette.placed = true;
      return false;
    }
    cassette.currentX += (targetX - cassette.currentX) * dampValue;
    cassette.currentY += (targetY - cassette.currentY) * dampValue;
    cassette.currentZ += (targetZ - cassette.currentZ) * dampValue;
    cassette.currentScale += (targetScale - cassette.currentScale) * dampValue;
    cassette.currentRotY += (targetRotY - cassette.currentRotY) * dampValue;
    return (
      Math.abs(targetX - cassette.currentX) > 0.002 ||
      Math.abs(targetY - cassette.currentY) > 0.002 ||
      Math.abs(targetZ - cassette.currentZ) > 0.002 ||
      Math.abs(targetScale - cassette.currentScale) > 0.002 ||
      Math.abs(targetRotY - cassette.currentRotY) > 0.002
    );
  }

  // Hover видимого бокового бокса: цель 1 только у неактивной видимой кассеты
  // в обычном режиме (не drag, не detail, не reduced-motion). В tick hoverT
  // дампится к цели и на границе 0.002 снапится точно в цель — цикл встаёт в idle.
  function hoverTargetFor(isHovered, heroWeight, detailOpen, dragging, reduced) {
    return isHovered && !detailOpen && !dragging && !reduced && heroWeight < 0.9 ? 1 : 0;
  }

  function stepHoverT(current, target, dampValue) {
    var v = current + (target - current) * dampValue;
    if (Math.abs(target - v) <= 0.002) v = target;
    return v;
  }

  function smoothRange(t, edge0, edge1) {
    if (t <= edge0) return 0;
    if (t >= edge1) return 1;
    var u = (t - edge0) / (edge1 - edge0);
    return u * u * (3 - 2 * u);
  }

  // Двухфазная механика открытия в #modal-view:
  // 1) 0..0.22 — откидываются передние скобы-защёлки;
  // 2) 0.14..1.0 — поднимается крышка;
  // 3) 0.35..1.0 — 3 внутренних кейса мягко подаются вверх на +0.04.
  function latchOpenAngle(detailOpenT) {
    return smoothRange(detailOpenT, 0, 0.22) * 0.55;
  }

  function lidOpenAngle(detailOpenT) {
    return smoothRange(detailOpenT, 0.14, 1) * 1.05;
  }

  function casesLiftOffset(detailOpenT) {
    return smoothRange(detailOpenT, 0.35, 1) * 0.04;
  }

  // Тихий fade-in для кассет, добавленных после смены фильтра (без сдвига координат).
  function stepSpawnT(current, dampValue, reduced) {
    if (reduced || current >= 0.998) return 1;
    var next = current + (1 - current) * dampValue;
    return next >= 0.998 ? 1 : next;
  }

  // Одноразовый световой прогон по LED-индикатору (0 -> 1 за duration сек, строго idle-safe).
  function stepLedWave(current, delta, duration, reduced) {
    if (reduced || current >= 1) return 1;
    var dur = duration > 0 ? duration : 0.65;
    var next = current + Math.max(0, delta) / dur;
    return next >= 1 ? 1 : next;
  }

  // Двусторонняя адаптация разрешения: быстро снижает pixelRatio при просадках (<36 FPS)
  // и плавно возвращает обратно к baseRatio после серии ровных кадров (~60 FPS).
  function stepAdaptiveRatio(currentRatio, baseRatio, emaDelta) {
    if (emaDelta > 0.028 && currentRatio > 0.65) {
      return Math.max(0.65, currentRatio * 0.86);
    }
    if (emaDelta > 0 && emaDelta < 0.017 && currentRatio < baseRatio - 0.01) {
      return Math.min(baseRatio, currentRatio * 1.06);
    }
    return currentRatio;
  }

  function stepUserMotion(delta, damp14) {
    if (!Number.isFinite(state.spinTarget)) {
      state.spinTarget = state.spinYaw + (state.spinVelocity || 0);
    }
    var spin = stepSpinYaw(state.spinYaw || 0, state.spinTarget, delta);
    if (!state.isDragging && !spin.moving) {
      state.userDragYaw += (0 - state.userDragYaw) * damp14;
    }
    if (!state.isDragging) {
      state.userDragPitch += (0 - state.userDragPitch) * damp14;
    }
    state.spinYaw = spin.yaw;
    state.spinTarget = spin.target;
    state.spinVelocity = Math.abs(spin.remaining);
  }

  function normalizeYawAtRest(yaw) {
    var twoPi = Math.PI * 2;
    var wrapped = yaw % twoPi;
    if (wrapped >= Math.PI) wrapped -= twoPi;
    else if (wrapped < -Math.PI) wrapped += twoPi;
    return wrapped === 0 ? 0 : wrapped;
  }

  // Плавный разгон и торможение 360°-осмотра; нормализация yaw — только в покое,
  // поэтому кадр прибытия ещё показывает полный оборот.
  function stepSpinYaw(spinYaw, spinTarget, delta) {
    var remaining = spinTarget - spinYaw;
    var absRem = Math.abs(remaining);
    if (absRem <= 0.01) {
      var settledYaw = normalizeYawAtRest(spinTarget);
      return { yaw: settledYaw, target: settledYaw, remaining: 0, moving: false };
    }
    var endFactor = Math.min(1, absRem / 1.4);
    var twoPi = Math.PI * 2;
    var phase = ((spinYaw % twoPi) + twoPi) % twoPi;
    var startDist = Math.min(phase, twoPi - phase);
    var startFactor = absRem > 1.5 ? Math.min(1, 0.42 + startDist / 0.65) : 1;
    var speed = (3.6 + 8.4 * endFactor) * startFactor;
    var step = Math.min(absRem, delta * speed);
    var yaw = spinYaw + (remaining > 0 ? step : -step);
    return { yaw: yaw, target: spinTarget, remaining: spinTarget - yaw, moving: true };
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

    // Активный id считаем один раз за кадр (раньше activeSlide() дёргался дважды:
    // в минутном refresh и здесь), дальше переиспользуем currentActiveId.
    var currentActiveId = activeId();

    if (elapsed - state.lastScreenRefresh > 60) {
      state.lastScreenRefresh = elapsed;
      var refreshCassette = state.cassetteMap ? state.cassetteMap.get(currentActiveId) : null;
      var refreshItem = state.itemMap ? state.itemMap[currentActiveId] : null;
      if (refreshCassette && refreshItem)
        updateScreen(refreshCassette, refreshItem, screenIntentFor(currentActiveId));
    }
    if (currentActiveId !== state.lastActiveId) {
      var previousActiveId = state.lastActiveId;
      state.lastActiveId = currentActiveId;
      state.intentKey = '';
      state.shadowDirty = true;
      resetScreenIntents(previousActiveId, currentActiveId);
      if (previousActiveId && currentActiveId && state.cassetteMap) {
        var arrivedCassette = state.cassetteMap.get(currentActiveId);
        if (arrivedCassette) triggerLedWave(arrivedCassette, arrivedCassette.ledColor, 0.48);
      }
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

    // Плавное двухфазное открытие замков, крышки и внутренних кейсов при детальном просмотре
    var detailOpen = isDetailViewOpen() && list.length > 0;
    if (document.body && state.lastDetailOpen !== detailOpen) {
      state.lastDetailOpen = detailOpen;
      document.body.classList.toggle('nova-detail-open', detailOpen);
    }
    var targetDetailOpenT = detailOpen ? 1 : 0;
    var targetDetailLift = detailOpen ? 1 : 0;
    var moving = false;

    var damp10 = dampFactor(delta, 10, reduced);
    var detailMotion =
      Math.abs(targetDetailOpenT - state.detailOpenT) > 0.001 ||
      Math.abs(targetDetailLift - state.detailLift) > 0.002;
    if (detailMotion) moving = true;
    state.detailOpenT += (targetDetailOpenT - state.detailOpenT) * damp8;
    if (Math.abs(targetDetailOpenT - state.detailOpenT) <= 0.001) {
      state.detailOpenT = targetDetailOpenT;
    }
    state.detailLift += (targetDetailLift - state.detailLift) * damp75;
    if (Math.abs(targetDetailLift - state.detailLift) <= 0.002) {
      state.detailLift = targetDetailLift;
    }
    var latchAngle = latchOpenAngle(state.detailOpenT);
    state.lidAngle = lidOpenAngle(state.detailOpenT);
    var casesLift = casesLiftOffset(state.detailOpenT);

    var damp7 = dampFactor(delta, 7, reduced);

    if (list.length === 0) {
      state.carouselPos = -1;
      state.carouselLen = 0;
      state.lastStepDir = 0;
    } else if (state.carouselPos < 0) {
      state.carouselPos = activeIdx;
      state.carouselLen = list.length;
      state.lastStepDir = 0;
    } else if (state.carouselLen !== list.length) {
      // Длина изменилась: сохраняем ближайшего представителя в новой длине,
      // а не снапим всю карусель в канонический индекс.
      state.carouselPos = remappedCarouselPos(state.carouselPos, activeIdx, list.length);
      state.carouselLen = list.length;
      state.lastStepDir = 0;
    } else {
      // carouselPos непрерывен: цель — ближайший представитель activeIdx,
      // поэтому переход через шов (N-1 -> 0) идёт вперёд, а не телепортируется.
      var stepped = stepCarouselPos(
        state.carouselPos,
        activeIdx,
        list.length,
        damp7,
        state.lastStepDir,
      );
      state.carouselPos = stepped.pos;
      if (stepped.moving) moving = true;
      if (stepped.settled) state.lastStepDir = 0;
    }

    var activeOffset = list.length ? state.carouselPos : 0;
    var heroShadowMoved = false;
    // Массив raycast переиспользуем между кадрами вместо нового [] на каждый tick.
    if (!Array.isArray(state.raycastList)) state.raycastList = [];
    state.raycastList.length = 0;
    for (var idx = 0; idx < list.length; idx += 1) {
      var entry = list[idx];
      var cassette = state.cassetteMap.get(entry.id);
      if (!cassette) continue;
      var offset = wrappedCarouselOffset(idx, activeOffset, list.length);
      var absOffset = Math.abs(offset);

      var arch = Math.min(1, absOffset);
      var archSmooth = arch * arch * (3 - 2 * arch);
      var heroWeight = 1 - archSmooth;
      var sideSign = offset === 0 ? 1 : offset > 0 ? 1 : -1;
      var outer = Math.max(0, absOffset - 1);
      var outerDepth = outer * 1.45;
      // Дальние слоты плавно заворачивают в полукруглую 3D-дугу: крайние боксы ±2
      // целиком остаются в кадре и растворяются в студийной дымке глубиной, а не режутся краем.
      var targetX = sideSign * (Math.min(absOffset, 1) * STEP_X + outer * (STEP_X * 0.6));
      var targetScale = Math.max(
        0.46,
        HERO_SCALE - archSmooth * (HERO_SCALE - SIDE_SCALE) - Math.max(0, absOffset - 1) * 0.12,
      );
      // Опора плавно переходит от основания паллеты (центр) к дну бокса: бокс стоит на полу.
      var targetY =
        -1.01 - (PALLET_BASE_Y + (CRATE_BOTTOM_Y - PALLET_BASE_Y) * archSmooth) * targetScale;
      var zCurve = Math.pow(Math.max(0, absOffset - 0.35), 1.15);
      var targetZ = 0.72 - outerDepth - archSmooth * 1.35 - zCurve * 1.1;
      var sideRotY = Math.max(
        -0.92,
        Math.min(0.92, offset * -0.32 - 0.05 * sideSign - sideSign * outer * 0.14),
      );
      var targetRotY = sideRotY * archSmooth;

      // Видимость следует за затуханием: на ~2.45 opacity уже 0, поэтому
      // кассета гаснет до скрытия и появляется из прозрачности, без «попа».
      var fadeOpacity = slotFadeOpacity(absOffset, VISIBLE_RANGE, FADE_SPAN);
      cassette.slotVisible = fadeOpacity > 0;
      cassette.group.visible =
        cassette.slotVisible && detailAllowsVisible(detailOpen, heroWeight, absOffset);

      // Быстрый пропуск далёких скрытых кассет: при десятках/сотнях закупок
      // не гоняем позу, цвет и материалы для боксов вне видимой дуги.
      if (
        !cassette.group.visible &&
        fadeOpacity === 0 &&
        cassette.lastFadeOpacity === 0 &&
        cassette.placed &&
        !cassette.shadowCaster
      ) {
        if (cassette.shadow) cassette.shadow.visible = false;
        cassette.currentX = targetX;
        cassette.currentY = targetY;
        cassette.currentZ = targetZ;
        cassette.currentScale = targetScale;
        cassette.currentRotY = targetRotY;
        continue;
      }

      // Ленивая отрисовка OLED: скрытые за пределами диапазона кассеты не рисуют
      // 1024×640 canvas и не грузят текстуру в GPU, пока не войдут в кадр.
      if (cassette.group.visible && cassette.screenDirty) {
        cassette.screenDirty = false;
        updateScreen(cassette, entry.item, screenIntentFor(cassette.id));
      }

      // Скрытая кассета не замораживается: поза обновляется всегда, иначе появление
      // было бы полётом из старой позиции; её дельты в moving не учитываем.
      var poseMoving = advanceCassettePose(
        cassette,
        targetX,
        targetY,
        targetZ,
        targetScale,
        targetRotY,
        damp14,
      );
      if (cassette.group.visible) {
        state.raycastList.push(cassette.hitProxy || cassette.group);
        if (poseMoving) {
          moving = true;
          if (heroWeight > 0.15) heroShadowMoved = true;
        }
        if (cassette.spawnT !== undefined && cassette.spawnT < 1) {
          cassette.spawnT = stepSpawnT(cassette.spawnT, damp10, reduced);
          if (cassette.spawnT < 1) moving = true;
          fadeOpacity *= cassette.spawnT;
        }
      }

      // Тени в shadow pass бросает только центральный бокс на паллете (экономия ~75% shadow pass);
      // у боковых слотов приземлённость даёт двуслойная контактная тень.
      var shouldCastShadow = !!(
        state.config &&
        state.config.shadows &&
        !state.dynamicNoShadow &&
        heroWeight > 0.15
      );
      if (cassette.shadowMeshes && cassette.shadowCaster !== shouldCastShadow) {
        cassette.shadowCaster = shouldCastShadow;
        state.shadowDirty = true;
        for (var sm = 0; sm < cassette.shadowMeshes.length; sm += 1) {
          cassette.shadowMeshes[sm].castShadow = shouldCastShadow;
        }
      }

      // Винты безеля (1.3 см) рисуем только у центрального бокса: на боковых слотах
      // в дуге они неразличимы, минус 16 draw calls по карусели.
      if (cassette.screwMeshes && cassette.screwMeshes.length) {
        var wantScrews = heroWeight > 0.15;
        if (cassette.screwsVisible !== wantScrews) {
          cassette.screwsVisible = wantScrews;
          for (var si = 0; si < cassette.screwMeshes.length; si += 1) {
            cassette.screwMeshes[si].visible = wantScrews;
          }
        }
      }

      // Hover бокового бокса — надстройка поверх позы (позу не трогаем, поэтому
      // возврат в idle точен): +0.16 к z, ×1.05 к масштабу и лёгкий доворот к камере (-14%).
      var prevHoverT = cassette.hoverT || 0;
      cassette.hoverT = stepHoverT(
        prevHoverT,
        hoverTargetFor(
          state.hoverCassetteId === cassette.id,
          heroWeight,
          detailOpen,
          state.isDragging,
          reduced,
        ),
        damp8,
      );
      if (cassette.group.visible && cassette.hoverT !== prevHoverT) moving = true;
      var hoverScale = 1 + cassette.hoverT * 0.05;
      var hoverZ = cassette.currentZ + cassette.hoverT * 0.16;
      var hoverRotY = cassette.currentRotY * (1 - cassette.hoverT * 0.14);

      cassette.group.position.set(cassette.currentX, cassette.currentY, hoverZ);
      cassette.group.scale.setScalar(cassette.currentScale * hoverScale);
      cassette.group.rotation.y = hoverRotY + (state.userDragYaw + state.spinYaw) * heroWeight;
      cassette.group.rotation.x = state.userDragPitch * heroWeight;
      cassette.group.rotation.z = 0;

      if (cassette.shadow) {
        cassette.shadow.visible = cassette.group.visible && list.length > 0;
        if (cassette.shadow.visible) {
          cassette.shadow.position.set(
            cassette.currentX,
            PALLET_BASE_Y * HERO_SCALE - 0.004,
            hoverZ,
          );
          cassette.shadow.scale.setScalar(cassette.currentScale * hoverScale);
          cassette.shadow.rotation.y = cassette.group.rotation.y;
        }
      }

      // Интерьер и раздельный корпус крышки включаются только при реальном открытии:
      // все закрытые боксы рисуются слитым closedGroup (минус 4 draw call на бокс).
      var interiorVisible = heroWeight > 0 && (state.lidAngle > 0.001 || detailOpen);
      if (cassette.closedGroup && cassette.openGroup) {
        if (cassette.closedGroup.visible === interiorVisible) {
          cassette.closedGroup.visible = !interiorVisible;
          cassette.openGroup.visible = interiorVisible;
          if (cassette.shadowCaster) state.shadowDirty = true;
        }
      }
      if (interiorVisible) {
        if (cassette.lidPivot) {
          cassette.lidPivot.rotation.x = -state.lidAngle * heroWeight;
        }
        if (cassette.latchPivot) {
          cassette.latchPivot.rotation.x = -latchAngle * heroWeight;
        }
      }
      var caseLiftY = casesLift * heroWeight;
      if (cassette.interiorFoam) cassette.interiorFoam.visible = interiorVisible;
      if (cassette.interiorCases) {
        cassette.interiorCases.visible = interiorVisible;
        cassette.interiorCases.position.y = caseLiftY;
      }
      if (cassette.interiorCasesHw) {
        cassette.interiorCasesHw.visible = interiorVisible;
        cassette.interiorCasesHw.position.y = caseLiftY;
      }
      if (cassette.interiorLidFoam) cassette.interiorLidFoam.visible = interiorVisible;

      // 100% непрозрачные боксы #003594 с лёгким приглушением боковых позиций по глубине.
      // Hover поднимает боковую кассету до полной яркости (glowWeight = max(hero, hover))
      // вместе с OLED и статусным LED: экран бокового бокса держим на 0.78, hover/hero — на 1.0.
      var glowWeight = Math.max(heroWeight, cassette.hoverT || 0);
      _tmpColor.copy(cassette.dimColor).lerp(cassette.targetColor, glowWeight);
      var colorMoving =
        Math.abs(cassette.bodyMat.color.r - _tmpColor.r) +
          Math.abs(cassette.bodyMat.color.g - _tmpColor.g) +
          Math.abs(cassette.bodyMat.color.b - _tmpColor.b) >
        0.002;
      if (cassette.group.visible && colorMoving) moving = true;
      // Lerp только при реальном расхождении: settled-кассета не дёргает материал каждый кадр.
      if (colorMoving) cassette.bodyMat.color.lerp(_tmpColor, damp8);
      if (
        cassette.screenMat &&
        (cassette.lastGlow === undefined ||
          cassette.lastGlow < 0 ||
          Math.abs(cassette.lastGlow - glowWeight) > 0.004)
      ) {
        cassette.screenMat.color.setScalar(0.78 + 0.22 * glowWeight);
        cassette.lastGlow = glowWeight;
      }

      // Аппаратный 8-сегментный LED-световод (64×8 px): текстуру перерисовываем только
      // при прогоне или смене срочности/стадии; яркость по слоту — через ledMat.color без upload.
      var ledWaving = cassette.ledWaveT !== undefined && cassette.ledWaveT < 1;
      if (cassette.group.visible && cassette.ledCanvas && (ledWaving || cassette.ledDirty)) {
        if (ledWaving) {
          cassette.ledWaveT = stepLedWave(cassette.ledWaveT, delta, cassette.ledWaveDur, reduced);
        }
        drawLedCanvas(
          cassette.ledCanvas,
          cassette.ledColor,
          cassette.ledUrgency,
          cassette.ledWaveT,
          1,
          cassette.ledWaveColor,
        );
        if (cassette.ledTex) cassette.ledTex.needsUpdate = true;
        cassette.ledDirty = false;
        if (cassette.ledWaveT < 1) moving = true;
      }
      if (
        cassette.group.visible &&
        cassette.ledMat &&
        (cassette.lastLedGlow === undefined ||
          cassette.lastLedGlow < 0 ||
          Math.abs(cassette.lastLedGlow - glowWeight) > 0.01)
      ) {
        cassette.ledMat.color.setScalar(0.72 + 0.28 * glowWeight);
        cassette.lastLedGlow = glowWeight;
      }

      // Затухание у границы диапазона — поверх приглушения по глубине выше:
      // hero (absOffset 0) и соседи до ±2 остаются на opacity 1, дальше материалы
      // гаснут к 0. Без изменений значения материалы не трогаем (idle-safe).
      if (applySlotFade(cassette, fadeOpacity) && cassette.group.visible) moving = true;
      if (cassette.shadowMat) {
        var shadowDepthWeight = Math.max(0.14, 1 - absOffset * 0.38);
        var targetShadow = Math.round(fadeOpacity * shadowDepthWeight * 0.78 * 1000) / 1000;
        if (cassette.lastDepthShadow !== targetShadow) {
          cassette.lastDepthShadow = targetShadow;
          cassette.shadowMat.opacity = targetShadow;
        }
      }
    }

    // (Тень каждой кассеты уже выставлена выше как shadow.visible = group.visible —
    // отдельный проход по cassetteMap в каждом кадре был избыточен.)

    // Единственный стальной смарт-паллет под центральным активным карго-боксом
    if (state.activePallet) {
      state.activePallet.visible = list.length > 0;
      state.activePallet.rotation.set(state.userDragPitch, state.userDragYaw + state.spinYaw, 0);
      // Клик по выступающей палубе открывает активную закупку, как клик по боксу.
      state.activePallet.userData.requestId = currentActiveId;
      if (state.palletHitProxy) state.palletHitProxy.userData.requestId = currentActiveId;
      if (state.activePallet.visible && currentActiveId) {
        state.raycastList.push(state.palletHitProxy || state.activePallet);
      }
    }

    var useParallax = !!(state.config && state.config.parallax && !reduced);
    var cameraX = useParallax ? state.pointerSmooth.x * 0.28 : 0;
    var cameraY = 1.32 + state.detailLift * 0.5 - (useParallax ? state.pointerSmooth.y * 0.12 : 0);
    if (
      Math.abs(cameraX - state.camera.position.x) > 0.002 ||
      Math.abs(cameraY - state.camera.position.y) > 0.002
    )
      moving = true;
    state.camera.position.x += (cameraX - state.camera.position.x) * damp4;
    state.camera.position.y += (cameraY - state.camera.position.y) * damp4;
    state.camera.lookAt(0, -0.16 + state.detailLift * 0.14, 0);

    var userMotionActive =
      state.spinVelocity > 0.01 ||
      Math.abs((state.spinTarget || 0) - state.spinYaw) > 0.01 ||
      Math.abs(state.spinYaw) > 0.002 ||
      Math.abs(state.userDragYaw) > 0.002 ||
      Math.abs(state.userDragPitch) > 0.002;
    if (
      userMotionActive ||
      (useParallax &&
        (Math.abs(state.pointer.x - state.pointerSmooth.x) > 0.002 ||
          Math.abs(state.pointer.y - state.pointerSmooth.y) > 0.002))
    )
      moving = true;

    // Обновляем shadow map по требованию (autoUpdate=false): при простом параллаксе
    // камеры или статичном центре целый shadow pass пропускается.
    if (
      state.config &&
      state.config.shadows &&
      !state.dynamicNoShadow &&
      (state.shadowDirty || detailMotion || heroShadowMoved || userMotionActive || state.isDragging)
    ) {
      state.renderer.shadowMap.needsUpdate = true;
      state.shadowDirty = false;
    }

    // Быстрая двусторонняя адаптация каждые 24 кадра: при просадках (<36 FPS) снижает
    // pixelRatio, а при устойчивых лагах (<28 FPS) автоматически отключает shadowMap.
    if (state.lastFrameMoving) {
      state.emaDelta = state.emaDelta ? state.emaDelta * 0.88 + delta * 0.12 : delta;
      state.adaptFrames += 1;
      if (state.adaptFrames >= 24) {
        var nextRatio = stepAdaptiveRatio(
          state.adaptiveRatio,
          state.baseRatio || state.adaptiveRatio,
          state.emaDelta,
        );
        var heavy = state.emaDelta > 0.036;
        state.adaptFrames = 0;
        state.emaDelta = 0;
        if (Math.abs(nextRatio - state.adaptiveRatio) > 0.005) {
          state.adaptiveRatio = nextRatio;
          state.renderer.setPixelRatio(state.adaptiveRatio);
          state.renderer.setSize(state.width, state.height, false);
        }
        if (
          heavy &&
          state.adaptiveRatio <= 0.72 &&
          !state.dynamicNoShadow &&
          state.config.shadows
        ) {
          state.dynamicNoShadow = true;
          state.renderer.shadowMap.enabled = false;
          if (state.ground) state.ground.receiveShadow = false;
          if (state.activePallet) {
            state.activePallet.traverse(function (ch) {
              ch.castShadow = false;
              ch.receiveShadow = false;
            });
          }
        }
      }
    } else {
      state.emaDelta = 0;
      state.adaptFrames = 0;
    }
    state.lastFrameMoving = moving;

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
        if (c.screenDirty) return;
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
    state.hoverCassetteId = '';
    state.lastDetailOpen = false;
    state.lastStageCode = null;
    state.spinVelocity = 0;
    state.spinYaw = 0;
    state.spinTarget = 0;
    state.lidAngle = 0;
    state.detailOpenT = 0;
    state.detailLift = 0;
    state.userDragYaw = 0;
    state.userDragPitch = 0;
    state.pointer.x = 0;
    state.pointer.y = 0;
    state.pointerSmooth.x = 0;
    state.pointerSmooth.y = 0;
    state.isDragging = false;
    state.activePointerId = null;
    state.shadowDirty = true;
    state.dynamicNoShadow = false;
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
    var gpuInfo = detectGpuInfo();
    state.software = gpuInfo.software;
    state.quality = detectQuality(gpuInfo.software, gpuInfo.renderer);
    state.config = QUALITY[state.quality];
    var q = state.config;
    try {
      var renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        // MSAA дорог на очень высоком DPR и почти не нужен при 2x и выше.
        antialias: q.antialias && (window.devicePixelRatio || 1) < 2,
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
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = q.shadows;
      renderer.setClearColor(0x000000, 0);

      var scene = new THREE.Scene();
      var fogColor = '#f7f6f4';
      try {
        var computedBg = window.getComputedStyle(document.body).backgroundColor;
        if (computedBg && computedBg !== 'rgba(0, 0, 0, 0)' && computedBg !== 'transparent') {
          fogColor = computedBg;
        }
      } catch (fogErr) {}
      scene.fog = new THREE.Fog(fogColor, 9.4, 14.2);
      state.scene = scene;

      // PMREM CubeUV IBL дорог на каждом фрагменте без теней: включаем только на high.
      var hasEnv = state.quality === 'high';
      if (hasEnv) {
        var pmrem = new THREE.PMREMGenerator(renderer);
        var roomEnv = new THREE.RoomEnvironment(renderer);
        state.envTex = pmrem.fromScene(roomEnv, 0.04).texture;
        roomEnv.dispose();
        scene.environment = state.envTex;
        pmrem.dispose();
      } else {
        state.envTex = null;
        scene.environment = null;
      }

      var camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
      camera.position.set(0, 1.32, 6.45);
      camera.lookAt(0, -0.16, 0);
      state.camera = camera;

      // Студийное освещение: на low/software без PMREM компенсируем мягкой заполняющей подсветкой.
      scene.add(new THREE.HemisphereLight(0xfffaf5, 0xd8d0c2, hasEnv ? 0.62 : 0.92));
      var keyLight = new THREE.DirectionalLight(0xfff5ea, hasEnv ? 1.4 : 1.55);
      keyLight.position.set(-3.4, 6.2, 5.4);
      if (q.shadows) {
        var shadowSize = q.shadowMapSize || 1024;
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(shadowSize, shadowSize);
        // Плотный фрустум строго по габариту центрального паллета и бокса:
        // высокая плотность текселей даже на 512×512 (low) и бритвенная чёткость на 1024×1024 (high).
        keyLight.shadow.camera.near = 2.0;
        keyLight.shadow.camera.far = 14;
        keyLight.shadow.camera.left = -2.35;
        keyLight.shadow.camera.right = 2.35;
        keyLight.shadow.camera.top = 2.2;
        keyLight.shadow.camera.bottom = -2.2;
        keyLight.shadow.bias = -0.0004;
        keyLight.shadow.normalBias = 0.018;
      }
      scene.add(keyLight);
      state.keyLight = keyLight;
      var fillLight = new THREE.DirectionalLight(0xfff0e2, hasEnv ? 0.25 : 0.45);
      fillLight.position.set(3.5, 3.2, 3.8);
      scene.add(fillLight);
      var rimLight = new THREE.DirectionalLight(0xedf4ff, hasEnv ? 0.8 : 0.95);
      rimLight.position.set(4.8, 3.0, -4.0);
      scene.add(rimLight);

      buildShared(renderer);

      // Единственный стальной смарт-паллет с рифлёной палубой под активным карго-боксом.
      // В shadow pass участвуют только шасси и палуба (2 меша вместо 4 — чище тень и меньше draw calls).
      var activePallet = new THREE.Group();
      var addPalletPart = function (geo, mat, cast, receive) {
        var mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = !!(cast && q.shadows);
        mesh.receiveShadow = !!(receive && q.shadows);
        activePallet.add(mesh);
        freezeStaticMatrix(mesh);
      };
      addPalletPart(state.shared.palletChassisGeo, state.shared.palletChassisMat, true, true);
      addPalletPart(state.shared.palletDeckGeo, state.shared.palletDeckMat, true, true);
      addPalletPart(state.shared.palletSteelGeo, state.shared.hardwareMat, false, true);
      addPalletPart(state.shared.palletBrandGeo, state.shared.palletBrandMat, false, false);
      var palletHitProxy = new THREE.Mesh(state.shared.palletHitProxyGeo, state.shared.hitProxyMat);
      activePallet.add(palletHitProxy);
      freezeStaticMatrix(palletHitProxy);
      activePallet.position.set(0, 0, 0.72);
      activePallet.scale.setScalar(HERO_SCALE);
      scene.add(activePallet);
      state.activePallet = activePallet;
      state.palletHitProxy = palletHitProxy;

      var ground = new THREE.Mesh(
        new THREE.PlaneGeometry(24, 12),
        new THREE.ShadowMaterial({ opacity: 0.16 }),
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -1.01;
      ground.receiveShadow = q.shadows;
      scene.add(ground);
      freezeStaticMatrix(ground);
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
    clearTimeout(state.intentTimer);
    state.intentTimer = null;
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
    if (document.body) document.body.classList.remove('nova-detail-open');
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
        if (c.fadeMats) {
          c.fadeMats.forEach(function (m) {
            if (m && m.dispose) m.dispose();
          });
        } else {
          if (c.screenMat) c.screenMat.dispose();
          if (c.bodyMat) c.bodyMat.dispose();
        }
        if (c.shadowMat && c.shadowMat.dispose) c.shadowMat.dispose();
        if (c.screenTex && c.screenTex.dispose) c.screenTex.dispose();
        if (c.ledTex && c.ledTex.dispose) c.ledTex.dispose();
      });
      state.cassetteMap.clear();
      state.cassetteMap = null;
    }
    if (state.activePallet) {
      if (state.scene) state.scene.remove(state.activePallet);
      state.activePallet = null;
      state.palletHitProxy = null;
    }
    if (state.shared) {
      [
        'palletChassisGeo',
        'palletDeckGeo',
        'palletSteelGeo',
        'palletBrandGeo',
        'palletHitProxyGeo',
        'tubGeo',
        'lidGeo',
        'closedBodyGeo',
        'closedStrapsGeo',
        'closedHardwareGeo',
        'interiorFoamGeo',
        'interiorLidFoamGeo',
        'interiorCasesGeo',
        'interiorCasesHwGeo',
        'tubHardwareGeo',
        'lidHardwareGeo',
        'lidLatchesGeo',
        'tubStrapsGeo',
        'lidStrapsGeo',
        'hitProxyGeo',
        'bezelGeo',
        'screenGeo',
        'ledGeo',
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
        'hitProxyMat',
        'shadowMat',
        'shadowTex',
        'deckTex',
        'deckBumpTex',
        'bodyMicroTex',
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
    state.hoverCassetteId = '';
    state.lastDetailOpen = false;
    state.lastActiveId = '';
    state.carouselPos = -1;
    state.carouselLen = 0;
    state.lastStepDir = 0;
    state.lastStageCode = null;
    state.spinVelocity = 0;
    state.spinYaw = 0;
    state.spinTarget = 0;
    state.lidAngle = 0;
    state.detailOpenT = 0;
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

  function is3DViewVisible() {
    if (!document.body) return false;
    return (
      !document.body.classList.contains('nova-table-view') &&
      !document.body.classList.contains('nova-2d-view')
    );
  }

  function ensureInitializedFor3D() {
    if (state.ready && !state.disposed) return true;
    if (!is3DViewVisible()) return false;
    init();
    return state.ready;
  }

  function getStats() {
    var info = state.renderer && state.renderer.info ? state.renderer.info : null;
    var visibleBoxes = 0;
    if (state.cassetteMap) {
      state.cassetteMap.forEach(function (c) {
        if (c.group && c.group.visible) visibleBoxes += 1;
      });
    }
    return {
      ready: !!state.ready,
      quality: state.quality,
      shadowsEnabled: !!(
        state.renderer &&
        state.renderer.shadowMap &&
        state.renderer.shadowMap.enabled
      ),
      shadowMapSize: state.config ? state.config.shadowMapSize : 0,
      pixelRatio: state.adaptiveRatio || state.baseRatio || 0,
      drawCalls: info && info.render ? info.render.calls : 0,
      triangles: info && info.render ? info.render.triangles : 0,
      geometries: info && info.memory ? info.memory.geometries : 0,
      textures: info && info.memory ? info.memory.textures : 0,
      visibleBoxes: visibleBoxes,
      totalBoxes: state.cassetteMap ? state.cassetteMap.size : 0,
    };
  }

  window.NovaScene3D = {
    init: init,
    dispose: dispose,
    resize: function () {
      if (!ensureInitializedFor3D()) return;
      resize();
    },
    sync: function () {
      if (!ensureInitializedFor3D()) return;
      state.dataVersion += 1;
      requestFrame();
    },
    getStats: getStats,
    filterByStage: filterByStage,
    step: step,
    spin: spinActive,
    pulseLed: pulseLed,
    setScreenIntent: setScreenIntent,
    toggleStageLegend: toggleStageLegend,
    state: state,
  };

  window.filterByStage = filterByStage;
  window.novaStep = step;

  function boot() {
    // Навигация стрелками в #modal-view работает и в списочном/2D-режиме без подъёма WebGL.
    if (!document.documentElement.dataset.novaModalKeysBound) {
      document.documentElement.dataset.novaModalKeysBound = 'true';
      document.addEventListener('keydown', onModalKeyDown);
    }
    // Ленивая инициализация WebGL: если приложение открылось в списке или 2D,
    // GPU-контекст и геометрии не создаются до первого переключения в 3D.
    if (is3DViewVisible()) init();
  }

  if (document.readyState === 'complete') {
    boot();
  } else {
    document.addEventListener('DOMContentLoaded', boot);
  }
})();
